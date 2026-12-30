import { useState } from "react";
import CookMode from "./CookMode";

export default function App() {
  const [passcode, setPasscode] = useState(
    () => localStorage.getItem("passcode") ?? "",
  );
  if (passcode) return <CookMode passcode={passcode} />;

  return (
    <form
      className="mx-auto flex max-w-xl flex-col gap-3 p-6"
      onSubmit={(event) => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get(
          "passcode",
        ) as string;
        localStorage.setItem("passcode", value);
        setPasscode(value);
      }}
    >
      <h1 className="text-3xl font-bold">Saucy Fork · Kitchen</h1>
      <input
        name="passcode"
        type="password"
        required
        aria-label="Passcode"
        placeholder="Passcode"
        className="rounded border p-2"
      />
      <button className="rounded border p-2">Enter</button>
    </form>
  );
}
