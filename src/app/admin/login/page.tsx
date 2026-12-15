import { LoginForm } from "./LoginForm";
import { Logo } from "@/components/Logo";

export const metadata = { title: "Sign in", robots: { index: false } };

export default function LoginPage() {
  return (
    <div className="grid min-h-screen place-items-center px-5">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <LoginForm devHint={!process.env.ADMIN_PASSWORD && process.env.NODE_ENV !== "production"} />
      </div>
    </div>
  );
}
