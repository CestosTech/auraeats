import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// Vercel runs api/img.js in production; this runs the same code locally.
export const localPhotos = (): Plugin => ({
  name: "local-photos",
  configureServer(server) {
    server.middlewares.use("/api/img", async (req, res) => {
      const { GET } = await server.ssrLoadModule("/api/img.js");
      const out: Response = await GET(new Request(`http://localhost${req.originalUrl}`));
      res.statusCode = out.status;
      out.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await out.arrayBuffer()));
    });
  },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), localPhotos()],
  server: { port: 5183 },
});
