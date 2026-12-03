import { notFound } from "next/navigation";
import { Explorer } from "@/components/explorer/explorer";
import { categories, type Category } from "@/lib/types";
import { categoryMeta } from "@/lib/utils";
type Props = { params: Promise<{ category: string }> };
function safeCategory(value: string) {
  if (!categories.includes(value as Category)) notFound();
  return value as Category;
}
export async function generateMetadata({ params }: Props) {
  const category = safeCategory((await params).category);
  return { title: categoryMeta[category].label };
}
export default async function CategoryPage({ params }: Props) {
  const category = safeCategory((await params).category);
  return <Explorer key={category} category={category} />;
}
