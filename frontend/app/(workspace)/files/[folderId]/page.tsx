import { notFound } from "next/navigation";
import { Explorer } from "@/components/explorer/explorer";
export default async function Folder({ params }: { params: Promise<{ folderId: string }> }) {
  const { folderId } = await params;
  if (!/^[a-f\d]{24}$/i.test(folderId)) notFound();
  return <Explorer key={folderId} folderId={folderId} />;
}
