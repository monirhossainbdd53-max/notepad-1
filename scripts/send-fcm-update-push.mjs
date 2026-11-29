import crypto from 'crypto';

const rawServiceAccount = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
const appVersion = (process.env.APP_VERSION || '').trim();
const appName = (process.env.APP_NAME || 'Notes').trim();
const apkName = (process.env.APK_NAME || 'Notes.apk').trim();
const repo = (process.env.GITHUB_REPOSITORY || '').trim();
const topic = (process.env.FCM_TOPIC || 'app_updates').trim();

if (!rawServiceAccount) {
  console.log(
    '::warning::FIREBASE_SERVICE_ACCOUNT_JSON secret is not set; skipping instant FCM push notification.'
  );
  process.exit(0);
}

let serviceAccount;
try {
  serviceAccount = JSON.parse(rawServiceAccount);
} catch {
  console.error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.');
  process.exit(1);
}

const { project_id: projectId, client_email: clientEmail, private_key: privateKey } = serviceAccount;
if (!projectId || !clientEmail || !privateKey) {
  console.error('Service account JSON must contain project_id, client_email, and private_key.');
  process.exit(1);
}

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );

  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = base64Url(signer.sign(privateKey));
  const assertion = `${unsigned}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(`OAuth token exchange failed: ${JSON.stringify(tokenJson)}`);
  }
  return tokenJson.access_token;
}

async function main() {
  const accessToken = await getAccessToken();
  const tag = appVersion ? `v${appVersion.replace(/^v/i, '')}` : 'latest';
  const releasePageUrl = repo ? `https://github.com/${repo}/releases/tag/${tag}` : '';
  const releaseAssetName = apkName.replace(/\s+/g, '.');
  const downloadUrl = repo
    ? `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(releaseAssetName)}`
    : '';

  const messagePayload = {
    message: {
      topic,
      notification: {
        title: `${appName} Update Available (${tag})`,
        body: `A new version (${tag}) is ready on GitHub. Tap to update.`,
      },
      android: {
        priority: 'HIGH',
        notification: {
          channel_id: 'notes_app_updates',
          tag: 'app_update',
          icon: 'ic_stat_notification',
          color: '#D6AD3A',
        },
      },
      data: {
        type: 'app_update',
        latestVersion: appVersion.replace(/^v/i, ''),
        downloadUrl,
        releasePageUrl,
        releaseNotes: `New release ${tag} published on GitHub.`,
      },
    },
  };

  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messagePayload),
    }
  );

  const result = await res.json();
  if (!res.ok) {
    throw new Error(`FCM send failed (${res.status}): ${JSON.stringify(result)}`);
  }
  console.log(`FCM update notification sent to topic "${topic}":`, result.name || result);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
