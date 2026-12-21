export const Overview = () => (
  <div className="mx-auto flex flex-col items-center gap-3 px-6 pb-6 pt-2 text-center">
    <h1>
      <img
        alt="Javin"
        src="/images/javin/banner/javin-banner-black.svg"
        className="h-auto w-36 sm:w-48 dark:hidden"
      />
      <img
        alt="Javin"
        src="/images/javin/banner/javin-banner-white.svg"
        className="hidden h-auto w-36 sm:w-48 dark:block"
      />
    </h1>
    <p className="text-balance text-lg text-muted-foreground">
      A focused, no-nonsense AI search engine for crypto.
    </p>
  </div>
);
