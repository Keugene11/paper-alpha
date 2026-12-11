import { notFound } from "next/navigation";
import { FUNDS, fundBook, fundData } from "@/lib/funds";
import FundView from "@/components/FundView";

export const revalidate = 60;
export const generateStaticParams = () => FUNDS.map((f) => ({ id: f.id }));

export default async function FundPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const fund = FUNDS.find((f) => f.id === id);
  const data = fundData(id);
  if (!fund || !data) notFound();
  return <FundView fund={fund} book={await fundBook(id)} journal={data.journal} screen={data.screen} strategy={data.strategy} predictions={data.predictions} research={data.research} notes={data.notes} desk={data.desk} />;
}
