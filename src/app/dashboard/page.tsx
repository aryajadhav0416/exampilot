import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "../../../lib/supabase/server";
import DashboardClient from "./DashboardClient";

async function ProtectedDashboard() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return <DashboardClient userEmail={user.email ?? ""} />;
}

export default function DashboardPage() {
  // Suspense is required with cacheComponents: true when reading cookies
  return (
    <Suspense fallback={null}>
      <ProtectedDashboard />
    </Suspense>
  );
}

