import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChefHat, ChevronDown, ExternalLink, Home, LayoutGrid, LogOut, QrCode, Receipt, Share, ShoppingBag, User, UserPen, X } from "lucide-react";
import { authConfigured, requireLogin, signOutUser, useAuthState } from "../lib/auth";
import { basketCount, enc, useBasket } from "../lib/eats";
import { mainSite } from "../lib/api";
import { useMyKitchen } from "../lib/myKitchen";
import { useInstall } from "../lib/pwa";
import { Link, useLocation } from "../lib/router";
import { LoginDialog } from "./LoginDialog";
import { Toaster } from "./Toast";
import { ScannerHost, openScanner } from "./Scanner";
import { dinerOrigin, kitchensHref, kitchensSite } from "../lib/site";

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="AuraEats home">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-flash text-white shadow-sm">
        <ChefHat className="h-5 w-5" strokeWidth={2.2} />
      </span>
      <span className={`text-xl font-extrabold tracking-tight ${light ? "text-white" : "text-ink"}`}>
        Aura<span className="text-flash">Eats</span>
      </span>
      {kitchensSite && <span className="rounded-full bg-aura-deep px-2 py-0.5 text-[11px] font-bold tracking-wide text-gold uppercase">Kitchens</span>}
    </Link>
  );
}

function AccountButton() {
  const { user, ready } = useAuthState();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  if (!authConfigured) return null;
  if (!user)
    return (
      <button type="button" disabled={!ready} onClick={() => void requireLogin()} className="flex items-center gap-1.5 text-sm font-semibold" aria-label="Sign in">
        <User className="h-6 w-6 md:h-5 md:w-5" /> <span className="hidden md:inline">Sign in</span>
      </button>
    );
  const guest = user.isAnonymous;
  const first = guest ? "Guest" : user.displayName?.split(" ")[0] || user.phoneNumber || "there";
  const item = "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-gray-50";
  return (
    <div ref={box} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex items-center gap-1.5 text-sm font-semibold">
        <User className="h-6 w-6 md:h-5 md:w-5" />
        <span className="hidden max-w-28 truncate md:inline">{guest ? "Guest" : `Hi, ${first}`}</span>
        <ChevronDown className="hidden h-4 w-4 text-muted md:block" />
      </button>
      {open && (
        <div role="menu" className="fx-menu absolute top-9 right-0 z-50 w-56 origin-top-right rounded-2xl bg-white p-1.5 shadow-xl ring-1 ring-line" onClick={() => setOpen(false)}>
          <Link role="menuitem" href="/profile" className={item}>
            <UserPen className="h-4 w-4" /> Your profile
          </Link>
          {!kitchensSite && (
            <Link role="menuitem" href="/orders" className={item}>
              <Receipt className="h-4 w-4" /> My orders
            </Link>
          )}
          {guest ? (
            <>
              <p className="px-3 pt-2 pb-1 text-xs text-muted">You're ordering as a guest on this device.</p>
              <button role="menuitem" type="button" onClick={() => void requireLogin("Sign in with Google to keep your orders on any device.")} className={`${item} text-aura-dark`}>
                <User className="h-4 w-4" /> Sign in with Google
              </button>
            </>
          ) : (
            <>
              <Link role="menuitem" href="/kitchen" className={item}>
                <ChefHat className="h-4 w-4" /> {kitchensSite ? "Your kitchens" : "My kitchen"}
              </Link>
              <button role="menuitem" type="button" onClick={() => void signOutUser()} className={`${item} text-deal`}>
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function BasketLink() {
  const basket = useBasket();
  const count = basketCount(basket);
  if (!basket || !count) return null;
  return (
    <Link href={`/k/${enc(basket.kitchenId)}?basket=1`} className="relative flex items-center gap-1.5 text-sm font-semibold" aria-label={`Basket, ${count} items`}>
      <ShoppingBag className="h-6 w-6 md:h-5 md:w-5" />
      <span className="hidden md:inline">Basket</span>
      <span key={count} className="fx-pop absolute -top-1.5 -right-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-flash px-1 text-[10px] font-bold text-white ring-2 ring-white md:static md:ring-0">
        {count}
      </span>
    </Link>
  );
}

function KitchensHeader() {
  const kitchen = useMyKitchen();
  const nav = "text-sm font-semibold text-ink/80 hover:text-ink";
  return (
    <header className="pt-safe sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur print:hidden">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-5 px-3 sm:px-4">
        <Logo />
        <nav aria-label="Main" className="ml-4 hidden items-center gap-5 md:flex">
          {kitchen?.href && kitchen.href !== "/kitchen" && (
            <Link href={kitchen.href} className={nav}>
              Your kitchen
            </Link>
          )}
          <Link href="/kitchen" className={nav}>
            All kitchens
          </Link>
          <Link href="/join" className={nav}>
            Join a team
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-5">
          <a href={dinerOrigin} className="hidden items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink sm:flex">
            Diner site <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <AccountButton />
        </div>
      </div>
    </header>
  );
}

function Header() {
  const kitchen = useMyKitchen();
  const nav = "text-sm font-semibold text-ink/80 hover:text-ink";
  if (kitchensSite) return <KitchensHeader />;
  return (
    <header className="pt-safe sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur print:hidden">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-5 px-3 sm:px-4">
        <Logo />
        <nav aria-label="Main" className="ml-4 hidden items-center gap-5 md:flex">
          <Link href="/" className={nav}>
            Kitchens
          </Link>
          <Link href="/orders" className={nav}>
            My orders
          </Link>
          <Link href={kitchen?.href ?? kitchensHref("/")} className={nav}>
            {kitchen ? "My kitchen" : "For kitchens"}
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-5">
          <button type="button" onClick={openScanner} aria-label="Scan a table code" className="flex items-center gap-1.5 rounded-full bg-flash/10 px-3 py-1.5 text-sm font-bold text-flash-dark hover:bg-flash/15">
            <QrCode className="h-5 w-5" />
            <span className="hidden sm:inline">Scan</span>
          </button>
          <BasketLink />
          <AccountButton />
        </div>
      </div>
    </header>
  );
}

function MobileTabs() {
  const { pathname } = useLocation();
  const kitchen = useMyKitchen();
  const tabs = kitchensSite ? [
    { href: kitchen?.href && kitchen.href !== "/kitchen" ? kitchen.href : "/", label: "Kitchen", icon: ChefHat, match: (p: string) => p === "/" || /^\/kitchen\/[^/]+/.test(p) },
    { href: "/kitchen", label: "Kitchens", icon: LayoutGrid, match: (p: string) => p === "/kitchen" || p.startsWith("/join") },
    { href: "/profile", label: "Account", icon: User, match: (p: string) => p.startsWith("/profile") },
  ] : [
    { href: "/", label: "Kitchens", icon: Home, match: (p: string) => p === "/" || p.startsWith("/k/") || p.startsWith("/t/") },
    { href: "/orders", label: "Orders", icon: Receipt, match: (p: string) => p.startsWith("/orders") },
    { href: kitchen?.href ?? kitchensHref("/"), label: kitchen ? "My kitchen" : "For kitchens", icon: ChefHat, match: (p: string) => p.startsWith("/kitchen") },
    { href: "/profile", label: "Account", icon: User, match: (p: string) => p.startsWith("/profile") },
  ];
  return (
    <nav aria-label="Main" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-black/5 bg-white/90 shadow-[0_-6px_24px_-12px_rgba(17,24,39,0.18)] backdrop-blur-xl md:hidden print:hidden">
      <div className={`mx-auto grid max-w-lg ${tabs.length === 3 ? "grid-cols-3" : "grid-cols-4"} px-1 pt-1.5 pb-1`}>
        {tabs.map(({ href, label, icon: Icon, match }) => {
          const active = match(pathname);
          return (
            <Link
              key={label}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`group flex flex-col items-center gap-1 rounded-xl py-1 text-[11px] tracking-tight transition active:scale-95 ${active ? "font-bold text-flash-dark" : "font-medium text-gray-500"}`}
            >
              <span className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-300 ${active ? "fx-pill bg-flash/12" : "group-hover:bg-gray-100"}`}>
                <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.4 : 1.9} />
              </span>
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function Footer() {
  return (
    <footer className="mt-8 hidden border-t border-line bg-white md:block print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm text-muted">
        <div className="flex items-center gap-3">
          <Logo />
          <span>{kitchensSite ? "Your menu, table QR codes and orders, in one place." : "Menus, table ordering and live wait times from kitchens across Liberia."}</span>
        </div>
        <div className="flex gap-5">
          {kitchensSite ? (
            <a href={dinerOrigin} className="hover:text-ink">
              AuraEats for diners
            </a>
          ) : (
            <Link href={kitchensHref("/")} className="hover:text-ink">
              Put your kitchen on AuraEats
            </Link>
          )}
          <Link href="/terms" className="hover:text-ink">
            Terms
          </Link>
          <Link href="/privacy" className="hover:text-ink">
            Privacy
          </Link>
          <a href={mainSite} className="hover:text-ink">
            Aura home
          </a>
        </div>
      </div>
    </footer>
  );
}

function InstallBanner() {
  const { mode, install, dismiss } = useInstall();
  if (!mode) return null;
  return (
    <div className="fx-toast fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 flex items-center gap-3 rounded-2xl bg-aura-deep p-3 text-white shadow-xl md:inset-x-auto md:right-6 md:bottom-6 md:max-w-sm print:hidden">
      <img src="/aura-icon-192.png" alt="" className="h-11 w-11 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1 text-sm">
        <strong className="block">{kitchensSite ? "Get the AuraEats Kitchens app" : "Get the AuraEats app"}</strong>
        {mode === "ios" ? (
          <span className="text-white/80">
            Tap <Share className="inline h-4 w-4 align-text-bottom" aria-label="Share" /> then <b>Add to Home Screen</b>.
          </span>
        ) : (
          <span className="text-white/80">{kitchensSite ? "Your order board on your home screen, with order alerts." : "Faster, full screen, and on your home screen."}</span>
        )}
      </div>
      {mode === "prompt" && (
        <button type="button" onClick={() => void install()} className="shrink-0 rounded-full bg-gold px-4 py-2 text-sm font-extrabold text-ink">
          Install
        </button>
      )}
      <button type="button" onClick={dismiss} aria-label="Not now" className="shrink-0 rounded-full p-1 text-white/70 hover:text-white">
        <X className="h-5 w-5" />
      </button>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  // A diner at a table sees only the menu: no install nag while they order.
  const atTable = /^\/(t|dine)\//.test(pathname);
  return (
    <div className="flex min-h-screen flex-col">
      <div aria-hidden className="fixed inset-x-0 top-0 z-[42] h-[env(safe-area-inset-top)] bg-aura-deep md:hidden print:hidden" />
      <Header />
      <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-4 md:pb-6 print:max-w-none print:p-0">{children}</main>
      <Footer />
      {!atTable && <InstallBanner />}
      <MobileTabs />
      <LoginDialog />
      <Toaster />
      {!kitchensSite && <ScannerHost />}
    </div>
  );
}
