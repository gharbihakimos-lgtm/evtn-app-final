import { getVercelOidcToken } from '@vercel/oidc';
import { Firestore } from '@google-cloud/firestore';
import { ExternalAccountClient } from 'google-auth-library';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

let wifAuthClient = null;
let cachedFirestore = null;

export function getFirebaseAdminApp() {
  if (getApps().length) return getApps()[0];

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;
  const storageBucket = process.env.FIREBASE_STORAGE_BUCKET || process.env.VITE_FIREBASE_STORAGE_BUCKET;
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const workloadPoolId = process.env.GCP_WORKLOAD_IDENTITY_POOL_ID;
  const workloadProviderId = process.env.GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID;
  const serviceAccountEmail = process.env.GCP_SERVICE_ACCOUNT_EMAIL;
  const projectNumber = process.env.GCP_PROJECT_NUMBER;

  if (projectNumber && serviceAccountEmail && workloadPoolId && workloadProviderId) {
    const providerAudience =
      `//iam.googleapis.com/projects/${projectNumber}/locations/global/workloadIdentityPools/${workloadPoolId}/providers/${workloadProviderId}`;
    wifAuthClient = ExternalAccountClient.fromJSON({
      type: 'external_account',
      audience: providerAudience,
      subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
      token_url: 'https://sts.googleapis.com/v1/token',
      service_account_impersonation_url:
        `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${serviceAccountEmail}:generateAccessToken`,
      subject_token_supplier: {
        // Use Vercel's default team audience with the global issuer.
        getSubjectToken: () => getVercelOidcToken()
      }
    });

    const credential = {
      async getAccessToken() {
        const { token, res } = await wifAuthClient.getAccessToken();
        if (!token) throw new Error('Google Cloud did not return an access token.');
        return {
          access_token: token,
          expires_in: Number(res?.data?.expires_in) || 3600
        };
      }
    };

    return initializeApp({ projectId, storageBucket, credential });
  }

  if (serviceAccountJson) {
    return initializeApp({ projectId, storageBucket, credential: cert(JSON.parse(serviceAccountJson)) });
  }

  return initializeApp({ projectId, storageBucket, credential: applicationDefault() });
}

export function getAdminFirestore(app = getFirebaseAdminApp()) {
  if (cachedFirestore) return cachedFirestore;
  if (wifAuthClient) {
    cachedFirestore = new Firestore({
      projectId: app.options.projectId || process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID,
      authClient: wifAuthClient
    });
    return cachedFirestore;
  }
  cachedFirestore = getFirestore(app);
  return cachedFirestore;
}
