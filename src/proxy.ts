import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const estPublique = createRouteMatcher(["/", "/sign-in(.*)", "/sign-up(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  if (!estPublique(req)) await auth.protect();
});

export const config = {
  matcher: [
    // Ignore les fichiers statiques et internes de Next.js
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
