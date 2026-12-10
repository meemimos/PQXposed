// Adds the "typing" class that type.js uses to hide the terminal-style labels until they are typed out.
// Loaded as a plain script in <head> (no defer) so there is no flash, and kept in a file so the CSP needs no 'unsafe-inline'.
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  document.documentElement.classList.add("typing");
  setTimeout(function () { document.documentElement.classList.remove("typing"); }, 2500);
}
