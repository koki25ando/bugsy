/* Bugsy — Pro license verification.

   Keys are signed offline with ECDSA P-256 and verified here against the public
   key baked in below. Activating Pro therefore makes no network request at all,
   which is what lets the extension keep claiming it sends nothing anywhere.

   This is a client-side gate in code the user can read and edit, so it is not
   piracy-proof and is not meant to be. It exists so that people who want to pay
   have a way to. */
(function (root) {
  'use strict';

  // Raw uncompressed P-256 point, base64url. Printed by `scripts/license.py keygen`.
  var PUBLIC_KEY_B64 = 'BO4A4M_B8d-blkxezeX43LBZjHN8wrcALksDbYmP6Liz5Vj3Tqv5vOCHG6NWXQSb2JtlaNV-fLxeEcFw9bK11i8';

  var PREFIX = 'BUGSY-';
  var INVALID = { valid: false, tier: null, subject: null, reason: 'none' };

  var keyPromise = null;
  var cache = { input: null, result: null };

  function b64uToBytes(s) {
    var b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function publicKey() {
    if (!keyPromise) {
      keyPromise = crypto.subtle.importKey(
        'raw',
        b64uToBytes(PUBLIC_KEY_B64),
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      );
    }
    return keyPromise;
  }

  function fail(reason) {
    return { valid: false, tier: null, subject: null, reason: reason };
  }

  function verify(input) {
    var key = String(input == null ? '' : input).trim();
    if (!key) return Promise.resolve(INVALID);
    if (cache.input === key) return Promise.resolve(cache.result);

    var done = function (result) {
      cache = { input: key, result: result };
      return result;
    };

    if (key.indexOf(PREFIX) !== 0 || key.indexOf('.') < 0) {
      return Promise.resolve(done(fail('malformed')));
    }

    var parts = key.slice(PREFIX.length).split('.');
    if (parts.length !== 2) return Promise.resolve(done(fail('malformed')));

    var body, sig;
    try {
      body = b64uToBytes(parts[0]);
      sig = b64uToBytes(parts[1]);
    } catch (e) {
      return Promise.resolve(done(fail('malformed')));
    }
    if (sig.length !== 64) return Promise.resolve(done(fail('malformed')));

    return publicKey().then(function (pk) {
      return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pk, sig, body);
    }).then(function (ok) {
      if (!ok) return done(fail('signature'));

      var payload;
      try {
        payload = JSON.parse(new TextDecoder().decode(body));
      } catch (e) {
        return done(fail('payload'));
      }

      // Optional expiry. Lifetime keys simply omit it.
      if (payload.e && new Date(payload.e + 'T23:59:59Z').getTime() < Date.now()) {
        return done({ valid: false, tier: null, subject: payload.s || null, reason: 'expired' });
      }

      return done({
        valid: true,
        tier: payload.t || 'pro',
        subject: payload.s || null,
        issued: payload.d || null,
        expires: payload.e || null,
        reason: 'ok'
      });
    }).catch(function () {
      return done(fail('signature'));
    });
  }

  root.BUGSY_LICENSE = {
    verify: verify,
    PREFIX: PREFIX
  };
})(typeof self !== 'undefined' ? self : this);
