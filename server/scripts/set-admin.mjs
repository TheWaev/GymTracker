// Make an account an admin (may edit or delete any machine), or take it away.
// Run inside the container:  docker exec gymtracker node scripts/set-admin.mjs <username> [--remove]
// With no username, lists the current admins.
import { db } from '../src/db.js';

const [username, flag] = process.argv.slice(2);

if (!username) {
  const admins = db.prepare('SELECT username FROM users WHERE is_admin = 1 ORDER BY username').all();
  console.log(admins.length ? `Admins: ${admins.map((a) => a.username).join(', ')}` : 'No admins.');
  process.exit(0);
}
if (flag !== undefined && flag !== '--remove') {
  console.error('Usage: node scripts/set-admin.mjs <username> [--remove]');
  process.exit(1);
}

const admin = flag === '--remove' ? 0 : 1;
const { changes } = db.prepare('UPDATE users SET is_admin = ? WHERE username = ?').run(admin, username);
if (!changes) {
  console.error(`No account called ${username}.`);
  process.exit(1);
}
console.log(admin ? `${username} is now an admin.` : `${username} is no longer an admin.`);
