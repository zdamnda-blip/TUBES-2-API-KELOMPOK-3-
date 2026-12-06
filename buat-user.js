const fs = require('fs/promises');
const crypto = require('crypto');
const path = require('path');
const auth = require('./auth');

const FILE_USER = path.join(__dirname, 'data', 'users.json');
const DAFTAR_ROLE = ['admin', 'penonton'];

async function bacaDaftarUser() {
  try {
    return JSON.parse(await fs.readFile(FILE_USER, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function main() {
  const [username, password, role] = process.argv.slice(2);

  if (!username || !password || !DAFTAR_ROLE.includes(role)) {
    console.log(`Cara pakai: node buat-user.js <username> <password> <${DAFTAR_ROLE.join('|')}>`);
    process.exit(1);
  }

  const daftar = await bacaDaftarUser();
  if (daftar.some((u) => u.username === username)) {
    console.log(`Username ${username} sudah ada`);
    process.exit(1);
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const id = daftar.reduce((maks, u) => Math.max(maks, u.id), 0) + 1;

  daftar.push({
    id,
    username,
    role,
    salt,
    passwordHash: auth.hashPassword(password, salt)
  });

  await fs.mkdir(path.dirname(FILE_USER), { recursive: true });
  await fs.writeFile(FILE_USER, JSON.stringify(daftar, null, 2));
  console.log(`Akun ${username} (role ${role}) berhasil dibuat`);
}

main();