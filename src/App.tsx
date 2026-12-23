import { Layout } from "./components/Layout";
import { Empty } from "./components/ui";
import { Link, useLocation } from "./lib/router";
import { usePageMotion } from "./lib/motion";
import { HomePage } from "./pages/Home";
import { MenuPage } from "./pages/Menu";
import { OrderPage, OrdersPage } from "./pages/Orders";
import { JoinPage, KitchenPage } from "./pages/Kitchen";
import { PrintQrPage } from "./pages/PrintQr";
import { ProfilePage } from "./pages/Profile";
import { LegalPage } from "./pages/Legal";
import { dinerOrigin, kitchensSite } from "./lib/site";


function Route() {
  const { pathname } = useLocation();
  const parts = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (kitchensSite) {
    if (!parts.length) return <KitchenPage key="home" />;
    // Diner pages (menus, table codes, orders) live on the diner site; send them there.
    if (["k", "t", "dine", "orders"].includes(parts[0]) && dinerOrigin !== location.origin) {
      location.replace(dinerOrigin + location.pathname + location.search + location.hash);
      return null;
    }
  }
  if (!parts.length) return <HomePage />;
  switch (parts[0]) {
    case "k":
      if (parts[1]) return <MenuPage key={parts[1]} kitchenId={parts[1]} />;
      break;
    // Table codes: /t/<kitchen>/<table>. /dine/... is the address the Aura
    // app's own printed codes use, so those work here too.
    case "t":
    case "dine":
      if (parts[1] && parts[2]) return <MenuPage key={parts.join("/")} kitchenId={parts[1]} tableId={parts[2]} />;
      if (parts[1]) return <MenuPage key={parts[1]} kitchenId={parts[1]} />;
      break;
    case "orders":
      return parts[1] ? <OrderPage key={parts[1]} id={parts[1]} /> : <OrdersPage />;
    case "kitchen":
      if (parts[1] === "new") return <KitchenPage create />;
      if (parts[1] && parts[2] === "qr") return <PrintQrPage id={parts[1]} />;
      return <KitchenPage key={parts[1] || "home"} id={parts[1]} />;
    case "join":
      return <JoinPage />;
    case "profile":
      return <ProfilePage />;
    case "terms":
      return <LegalPage />;
    case "privacy":
      return <LegalPage privacy />;
  }
  return (
    <Empty title="Page not found">
      <Link href="/" className="font-bold text-aura-dark underline">
        {kitchensSite ? "Back to your kitchens" : "Back to kitchens"}
      </Link>
    </Empty>
  );
}

export function App() {
  const page = usePageMotion();
  return (
    <Layout>
      <div ref={page}>
        <Route />
      </div>
    </Layout>
  );
}
