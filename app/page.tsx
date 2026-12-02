import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

/**
 * No landing page: the root goes straight into the app. Signed-in users land
 * on the dashboard; everyone else goes to sign in. The proxy normally handles
 * this before render — this is the fallback when it doesn't run.
 */
export default async function Home() {
  const session = await auth();
  redirect(session?.user?.id ? "/dashboard" : "/login");
}
