#!/usr/bin/env python3
"""Generate the signing keypair and issue Bugsy Pro license keys.

Licenses are verified entirely offline: the extension ships the public key and
checks the signature with WebCrypto, so activating Pro makes no network request
and the "sends nothing anywhere" promise survives.

    # once, at the very beginning
    python3 scripts/license.py keygen

    # for every sale
    python3 scripts/license.py issue buyer@example.com

    # sanity check a key you issued
    python3 scripts/license.py check BUGSY-eyJ0...

The private key lands in .keys/ and is git-ignored. BACK IT UP. Lose it and you
can never issue another key that existing installs will accept, because the public
key is baked into every copy of the extension already out there.
"""

import argparse
import base64
import json
import pathlib
import sys
from datetime import date

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils as asym_utils

KEY_DIR = pathlib.Path(__file__).resolve().parent.parent / '.keys'
PRIVATE_PEM = KEY_DIR / 'license-signing-key.pem'
PREFIX = 'BUGSY-'


def b64u(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip('=')


def b64u_decode(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + '=' * (-len(s) % 4))


def load_private():
    if not PRIVATE_PEM.exists():
        sys.exit(f'no signing key at {PRIVATE_PEM}\nrun: python3 scripts/license.py keygen')
    return serialization.load_pem_private_key(PRIVATE_PEM.read_bytes(), password=None)


def cmd_keygen(args):
    if PRIVATE_PEM.exists() and not args.force:
        sys.exit(f'{PRIVATE_PEM} already exists. Pass --force only if you are certain:\n'
                 'replacing it invalidates every key you have ever issued.')

    KEY_DIR.mkdir(exist_ok=True)
    private = ec.generate_private_key(ec.SECP256R1())
    PRIVATE_PEM.write_bytes(private.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ))
    PRIVATE_PEM.chmod(0o600)

    # WebCrypto imports P-256 public keys most easily as a raw uncompressed point
    raw = private.public_key().public_bytes(
        encoding=serialization.Encoding.X962,
        format=serialization.PublicFormat.UncompressedPoint,
    )

    print(f'private key -> {PRIVATE_PEM}  (git-ignored — back this up)')
    print()
    print('Paste this into PUBLIC_KEY_B64 in src/license.js:')
    print()
    print(f'  {b64u(raw)}')
    print()


def cmd_issue(args):
    private = load_private()
    payload = {'t': args.tier, 's': args.subject, 'd': date.today().isoformat()}
    if args.expires:
        payload['e'] = args.expires

    body = json.dumps(payload, separators=(',', ':'), sort_keys=True).encode()
    der = private.sign(body, ec.ECDSA(hashes.SHA256()))

    # WebCrypto wants the raw r||s pair, not the DER structure OpenSSL emits
    r, s = asym_utils.decode_dss_signature(der)
    raw_sig = r.to_bytes(32, 'big') + s.to_bytes(32, 'big')

    print(f'{PREFIX}{b64u(body)}.{b64u(raw_sig)}')


def cmd_check(args):
    private = load_private()
    key = args.key.strip()
    if not key.startswith(PREFIX) or '.' not in key:
        sys.exit('malformed key')

    body_b64, sig_b64 = key[len(PREFIX):].split('.', 1)
    body = b64u_decode(body_b64)
    raw_sig = b64u_decode(sig_b64)
    if len(raw_sig) != 64:
        sys.exit(f'signature is {len(raw_sig)} bytes, expected 64')

    der = asym_utils.encode_dss_signature(
        int.from_bytes(raw_sig[:32], 'big'), int.from_bytes(raw_sig[32:], 'big'))
    try:
        private.public_key().verify(der, body, ec.ECDSA(hashes.SHA256()))
    except Exception as e:
        sys.exit(f'INVALID: {e}')

    print('valid')
    print(json.dumps(json.loads(body), indent=2))


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)

    g = sub.add_parser('keygen', help='create the signing keypair (run once)')
    g.add_argument('--force', action='store_true')
    g.set_defaults(func=cmd_keygen)

    i = sub.add_parser('issue', help='issue a license key for one buyer')
    i.add_argument('subject', help='email or order id, so a leaked key is traceable')
    i.add_argument('--tier', default='pro')
    i.add_argument('--expires', help='optional YYYY-MM-DD; omit for a lifetime key')
    i.set_defaults(func=cmd_issue)

    c = sub.add_parser('check', help='verify a key you issued')
    c.add_argument('key')
    c.set_defaults(func=cmd_check)

    args = ap.parse_args()
    args.func(args)


if __name__ == '__main__':
    main()
