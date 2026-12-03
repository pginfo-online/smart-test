import { Explorer } from "@/components/explorer/explorer";
export const metadata = { title: "Search" };
export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  const term = typeof q === "string" ? q.slice(0, 120) : "";
  return <Explorer key={term} mode="search" initialQuery={term} />;
}
