import { pathServerSDK } from "@vch-lt/path/next";
import { Status } from "./status";

export default async function Page() {
  const path = await pathServerSDK({});
  const user = await path.checkAuth();
  return (
    <main>
      <p>{user?.email ?? "Signed out"}</p>
      <Status />
    </main>
  );
}
