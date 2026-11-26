"use client";

import { useParams } from "next/navigation";
import DigitalReader from "../../../components/DigitalReader";

export default function ReaderRoute() {
  const params = useParams<{ id: string }>();
  return <DigitalReader productId={params.id} />;
}
