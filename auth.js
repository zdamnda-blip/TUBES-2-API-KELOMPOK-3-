const crypto = require('crypto');

const MASA_TOKEN = 3600;

function buatError(statusCode, pesan) {
    const err = new Error(pesan);
    err.statusCode = statusCode;
    return err;
}

function samaAman(a, b) {
    const x = Buffer.from(a);
    const y = Buffer.from(b);
    return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function periksaApiKey(req) {
    const kunci = req.headers['x-api-key'];
    if (!kunci) {
        throw buatError(401, 'API key tidak disertakan. Kirim melalui header x-api-key');
    }
    if (!samaAman(kunci, process.env.API_KEY)) {
        throw buatError(401, 'API key tidak dikenal');
    }
}

function passwordCocok(password, user) {
    const hash = crypto.scryptSync(password, user.salt, 32).toString('hex');
    return samaAman(hash, user.passwordHash);
}

function keBase64Url(data) {
    return Buffer.from(JSON.stringify(data)).toString('base64url');
}

function tandaTangan(teks) {
    return crypto.createHmac('sha256', process.env.TOKEN_SECRET).update(teks).digest('base64url');
}

function buatToken(user) {
    const header = keBase64Url({ alg: 'HS256', typ: 'JWT' });
    const payload = keBase64Url({
        sub: String(user.id),
        username: user.username,
        role: user.role,
        exp: Math.floor(Date.now() / 1000) + MASA_TOKEN
    });
    return `${header}.${payload}.${tandaTangan(`${header}.${payload}`)}`;
}

function bacaToken(token) {
    const bagian = token.split('.');
    if (bagian.length !== 3) {
        throw buatError(401, 'Format token tidak valid');
    }
    const [header, payload, ttd] = bagian;
    if (!samaAman(ttd, tandaTangan(`${header}.${payload}`))) {
        throw buatError(401, 'Tanda tangan token tidak cocok');
    }
    const isi = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (isi.exp < Math.floor(Date.now() / 1000)) {
        throw buatError(401, 'Token sudah kedaluwarsa, silakan login kembali');
    }
    return isi;
}

function bacaPengguna(req) {
    const nilai = req.headers['authorization'];
    if (!nilai || !nilai.startsWith('Bearer ')) return null;
    return bacaToken(nilai.slice(7));
}

function wajibRole(pengguna, roleYangBoleh) {
    if (!pengguna) {
        throw buatError(401, 'Anda belum login. Kirim token melalui header Authorization');
    }
    if (!roleYangBoleh.includes(pengguna.role)) {
        throw buatError(403, `Role ${pengguna.role} tidak berhak melakukan tindakan ini`);
    }
    return pengguna;
}

module.exports = { MASA_TOKEN, periksaApiKey, passwordCocok, buatToken, bacaPengguna, wajibRole };