import * as AppleAuthentication from "expo-apple-authentication";
import { deleteUser, OAuthProvider, reauthenticateWithCredential, type User } from "firebase/auth";
import { auth } from "@/src/lib/firebase";

async function revokeAppleAuthorization(user: User) {
  const apple = await AppleAuthentication.signInAsync();
  if (!apple.identityToken || !apple.authorizationCode) {
    throw new Error("Apple authorization incomplete");
  }

  // Reauthentication rejects credentials belonging to a different account.
  await reauthenticateWithCredential(
    user,
    new OAuthProvider("apple.com").credential({ idToken: apple.identityToken }),
  );
  const idToken = await user.getIdToken(true);
  if (auth.currentUser?.uid !== user.uid) throw new Error("Session changed");

  // Expo returns a native authorization code. Firebase JS revokeAccessToken
  // accepts only access tokens. Use the same CODE exchange as Firebase iOS.
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=${auth.app.options.apiKey}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Ios-Bundle-Identifier": "com.somin.drinky",
      },
      body: JSON.stringify({
        idToken,
        providerId: "apple.com",
        tokenType: "CODE",
        token: apple.authorizationCode,
      }),
    },
  );
  if (!response.ok) throw new Error("Apple revocation failed");
}

export async function deleteAccount(user: User) {
  if (user.providerData.some((provider) => provider.providerId === "apple.com")) {
    await revokeAppleAuthorization(user);
  }
  if (auth.currentUser?.uid !== user.uid) throw new Error("Session changed");
  // Firebase checks recent login first. Only a successful deletion triggers cleanup.
  await deleteUser(user);
}
