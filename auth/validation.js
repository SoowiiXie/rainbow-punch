function fixedEqual(a, b) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

async function passwordHash(password, salt = random(16), rounds = hashRounds) {
  const rawSalt = Uint8Array.from(salt.match(/../g), pair => parseInt(pair, 16));
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: rawSalt, iterations: rounds, hash: 'SHA-256' }, key, 256);
  return 'pbkdf2-sha256$' + rounds + '$' + salt + '$' + hex(bits);
}

function usernameOf(value) {
  const username = typeof value === 'string' ? value.trim().toLowerCase() : '';
  requireValue(/^[a-z][a-z0-9_-]{2,31}$/.test(username), 400, msg('auth.usernames_must_start_with_letter_3'));
  return username;
}

function validatePassword(value) {
  requireValue(typeof value === 'string' && value.length >= 8 && value.length <= 128, 400, msg('auth.passwords_must_8_128_characters'));
  return value;
}

