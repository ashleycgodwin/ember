import { redirect } from "next/navigation";

/** The card file is Ember's home screen */
export default function Home() {
  redirect("/contacts");
}
