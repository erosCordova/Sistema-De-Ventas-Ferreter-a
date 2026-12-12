import { redirect } from "next/navigation";

/** La dirección principal es la tienda; el personal entra por /login. */
export default function HomePage() {
  redirect("/tienda");
}
