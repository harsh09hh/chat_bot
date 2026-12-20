import { useState, type FormEvent } from "react";
import { Input } from "./ui/input";
import { useAuth } from "../lib/authContext";
import { errorMessage } from "../lib/http";

type Mode = "login" | "register";

export default function AuthScreen() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isRegister = mode === "register";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (isRegister) await register(name.trim(), email.trim(), password);
      else await login(email.trim(), password);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
    // On success the provider flips to "authenticated" and this screen unmounts.
  };

  const switchMode = () => {
    setMode(isRegister ? "login" : "register");
    setError(null);
  };

  return (
    <div className="flex min-h-dvh w-full items-center justify-center bg-gradient-to-b from-gradient-noise-top to-background p-4 text-foreground">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <span className="inline-flex flex-col items-center gap-2 select-none">
            <img src="/kyro-logo.png" alt="" className="size-14 rounded-xl" draggable={false} />
            <span className="text-2xl font-bold tracking-tight text-wordmark">Kyro</span>
          </span>
          <h1 className="mt-3 text-lg font-semibold">{isRegister ? "Create your account" : "Welcome back"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isRegister ? "Sign up to start chatting." : "Sign in to continue."}
          </p>
        </div>

        <form
          onSubmit={submit}
          className="space-y-3 rounded-xl border border-chat-border bg-chat-background p-5 shadow-lg"
        >
          {isRegister && (
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Name</span>
              <Input
                type="text"
                autoComplete="name"
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Email</span>
            <Input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Password</span>
            <Input
              type="password"
              autoComplete={isRegister ? "new-password" : "current-password"}
              required
              minLength={isRegister ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {isRegister && <span className="mt-1 block text-xs text-muted-foreground">At least 8 characters.</span>}
          </label>

          {error && (
            <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="border-reflect flex h-9 w-full items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
          >
            {busy ? "Please wait…" : isRegister ? "Sign up" : "Sign in"}
          </button>
        </form>

        <p className="mt-4 text-center text-sm text-muted-foreground">
          {isRegister ? "Already have an account?" : "New here?"}{" "}
          <button type="button" onClick={switchMode} className="font-medium text-primary hover:underline">
            {isRegister ? "Sign in" : "Create an account"}
          </button>
        </p>
      </div>
    </div>
  );
}
