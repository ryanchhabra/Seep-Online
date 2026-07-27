import ConnectionStatus from "@/components/ConnectionStatus";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 bg-zinc-50 px-6 font-sans dark:bg-black">
      <div className="flex flex-col items-center gap-3 text-center">
        <h1 className="text-4xl font-semibold tracking-tight text-black dark:text-zinc-50">
          Seep Online
        </h1>
        <p className="max-w-md text-lg text-zinc-600 dark:text-zinc-400">
          Real-time multiplayer Seep. Invite friends with a room code — no
          accounts required.
        </p>
      </div>
      <ConnectionStatus />
    </div>
  );
}
