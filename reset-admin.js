'use strict';
// Use: node reset-admin.js NayaPassword   (server band karke chalayein)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data'), F = path.join(DATA, 'db.json'), pw = process.argv[2], name = process.argv[3];
if (!pw || pw.length < 8) { console.log('Use karein: node reset-admin.js NayaPassword [username]\nPassword kam se kam 8 akshar ka ho.'); process.exit(1); }
if (!fs.existsSync(F)) { console.log('Abhi database nahi bana. Pehle site ek baar chalayein aur /admin/ par account banayein.'); process.exit(1); }
const db = JSON.parse(fs.readFileSync(F, 'utf8')); db.users = db.users || [];
const salt = crypto.randomBytes(16).toString('hex'), hash = crypto.scryptSync(pw, salt, 64).toString('hex');
let u = name ? db.users.find(x => x.user === name) : db.users.find(x => x.role === 'owner');
if (!u) { u = { id: crypto.randomBytes(5).toString('hex'), user: name || 'admin', role: 'owner' }; db.users.push(u); }
Object.assign(u, { salt, hash, totp: null, disabled: false, role: u.role === 'staff' ? 'owner' : u.role });
fs.writeFileSync(F, JSON.stringify(db, null, 1));
console.log('Ho gaya. Ab login karein:\n  username: ' + u.user + '\n  password: ' + pw + '\n(2-step login bhi band kar diya gaya hai.)');
