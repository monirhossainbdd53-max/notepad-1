import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const configPath = path.join(ROOT, 'app.config.json');
if (!fs.existsSync(configPath)) {
  console.error('app.config.json not found in project root.');
  process.exit(1);
}

const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const appName = String(cfg.appName || 'Notes').trim();
const appTagline = String(cfg.appTagline || 'Capture your thoughts').trim();
const appDescription = String(
  cfg.appDescription || 'A minimal, distraction-free notes and folder workspace.'
).trim();
const adminEmail = String(cfg.adminEmail || '').trim().toLowerCase();
const androidPackageId = String(cfg.androidPackageId || 'com.example.notes').trim();
const pageTitle = appTagline ? `${appName} — ${appTagline}` : appName;

function escapeAttr(val) {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// 1. Sync metadata.json
const metadataPath = path.join(ROOT, 'metadata.json');
if (fs.existsSync(metadataPath)) {
  const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  metadata.name = appName;
  metadata.description = appDescription;
  fs.writeFileSync(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`);
}

// 2. Sync capacitor.config.json
const capPath = path.join(ROOT, 'capacitor.config.json');
if (fs.existsSync(capPath)) {
  const cap = JSON.parse(fs.readFileSync(capPath, 'utf8'));
  cap.appId = androidPackageId;
  cap.appName = appName;
  fs.writeFileSync(capPath, `${JSON.stringify(cap, null, 2)}\n`);
}

// 3. Sync index.html title and meta tags
const indexPath = path.join(ROOT, 'index.html');
if (fs.existsSync(indexPath)) {
  let html = fs.readFileSync(indexPath, 'utf8');
  html = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeAttr(pageTitle)}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${escapeAttr(appDescription)}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${escapeAttr(pageTitle)}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${escapeAttr(appDescription)}" />`
    );
  fs.writeFileSync(indexPath, html);
}

// 4. Sync firestore.rules admin email
const rulesPath = path.join(ROOT, 'firestore.rules');
if (fs.existsSync(rulesPath) && adminEmail) {
  let rules = fs.readFileSync(rulesPath, 'utf8');
  rules = rules.replace(
    /request\.auth\.token\.email\s*==\s*'[^']*'/,
    `request.auth.token.email == '${adminEmail}'`
  );
  fs.writeFileSync(rulesPath, rules);
}

console.log(
  `Synced config -> appName="${appName}", appId="${androidPackageId}", adminEmail="${adminEmail}"`
);
