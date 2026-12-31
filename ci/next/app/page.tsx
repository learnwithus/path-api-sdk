import { pathServerSDK } from "@vch-lt/path/next";
import { Status } from "./status";

export default async function Page() {
  const path = await pathServerSDK();
  const { user } = await path.requireLearner("/?from=login");
  return (
    <main>
      <p>{user.email}</p>
      <Status />
    </main>
  );
}
