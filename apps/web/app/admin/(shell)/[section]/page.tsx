import AdminSectionPage from "@/components/admin/AdminSectionPage";

export default async function AdminSectionRoute({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  return <AdminSectionPage section={section} />;
}

