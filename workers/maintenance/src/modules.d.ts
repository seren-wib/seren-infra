// wrangler bundles `.html` files as text (rules in ../wrangler.toml).
declare module "*.html" {
  const html: string;
  export default html;
}
