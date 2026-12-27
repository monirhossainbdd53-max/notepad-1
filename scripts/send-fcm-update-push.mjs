import crypto from 'crypto';

const rawServiceAccount = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
const appVersion = (process.env.APP_VERSION || '').trim();
const appName = (process.env.APP_NAME || 'Note').trim();
const apkName = (process.env.APK_NAME || 'Note.apk').trim();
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
      scope:
        'https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore',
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

  const normalizedVersion = appVersion.replace(/^v/i, '');
  if (normalizedVersion) {
    const databaseId = (process.env.FIRESTORE_DATABASE_ID || '(default)').trim() || '(default)';
    const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents/app_config/app_update`;

    const fsRes = await fetch(docUrl, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: {
          latestVersion: { stringValue: normalizedVersion },
          downloadUrl: { stringValue: downloadUrl },
          releasePageUrl: { stringValue: releasePageUrl },
          releaseNotes: { stringValue: `New release ${tag} published on GitHub.` },
          updatedAt: { stringValue: new Date().toISOString() },
        },
      }),
    });

    if (!fsRes.ok) {
      const errText = await fsRes.text();
      console.log(`::warning::Could not update Firestore app_config/app_update (${fsRes.status}): ${errText}`);
    } else {
      console.log(`Firestore app_config/app_update synced to version ${normalizedVersion}.`);
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
