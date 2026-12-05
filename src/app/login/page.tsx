export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  return (
    <main className="login">
      <div className="card">
        <h1>Trip Planner</h1>
        <p className="muted">Enter your password to continue.</p>
        <form action="/api/login" method="post">
          <input type="hidden" name="next" value={next ?? "/"} />
          <input className="input" type="password" name="password" placeholder="Password" autoFocus required aria-label="Password" />
          {error && (
            <p className="status-error small" role="alert">
              ⚠ {error === "locked" ? "Too many attempts. Try again in 15 minutes." : "Wrong password."}
            </p>
          )}
          <button className="btn btn-primary">Sign in</button>
        </form>
      </div>
    </main>
  );
}
