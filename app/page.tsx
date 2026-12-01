import Image from "next/image";
import type { Metadata } from "next";
import { HomeAuthReturn } from "@/components/auth/home-auth-return";
import { GeofoxMark, Icon, type IconName } from "@/components/admin/icons";
import { HomeNavigation } from "@/components/home/home-navigation";
import { ProjectGallery } from "@/components/home/project-gallery";
import { ProjectInquiry } from "@/components/home/project-inquiry";
import "./home.css";

export const metadata: Metadata = {
  title: { absolute: "Geofox Apps — Websites, Apps & Connected Business Systems" },
  description: "Bring your next idea to life with Geofox Apps. Work with founder Janna Palacios on custom websites, apps, portals, and business workflows. Explore NovaNook and Round Rock SC, then tell us about your project.",
  alternates: { canonical: "https://www.geofoxapps.com/" },
  openGraph: {
    title: "Geofox Apps — Your next idea. Beautifully built.",
    description: "Custom websites, apps, and connected systems. Explore our work and start a conversation about your project.",
    url: "https://www.geofoxapps.com/",
    siteName: "Geofox Apps",
    type: "website",
    locale: "en_US",
  },
};

const services: { icon: IconName; title: string; description: string; examples: string[] }[] = [
  { icon: "globe", title: "Websites that mean business.", description: "Give your brand a polished home, tell your story clearly, and make the next step easy for the people you want to reach.", examples: ["Business websites", "Landing pages", "Redesigns", "Portfolios"] },
  { icon: "layers", title: "Ideas turned into apps.", description: "Bring a digital product to life with thoughtful interfaces, useful features, and an experience built around your audience.", examples: ["Web & mobile apps", "Digital products", "Memberships", "Product design"] },
  { icon: "grid", title: "A better way to run things.", description: "Bring customers, members, and staff into one connected experience, with tools that fit the way your business works.", examples: ["Customer portals", "Staff dashboards", "Registrations", "Internal tools"] },
  { icon: "bolt", title: "Less friction. More flow.", description: "Connect the steps behind your service, from an initial inquiry to a payment, a confirmation, and the information your team needs.", examples: ["Payments", "Forms & notifications", "Integrations", "Reporting"] },
];

const clubScreens = [
  { label: "Club website", src: "/images/projects/round-rock-sc.webp", width: 1363, height: 936, alt: "Round Rock SC website with the club crest, red player hero, and program navigation", caption: "Round Rock SC · Website design and development", kind: "desktop" as const },
  { label: "Family portal", src: "/images/projects/goplay-family.webp", width: 1348, height: 926, alt: "GoPlay family portal showing player accounts, program registrations, and account tools with sample information", caption: "GoPlay family interface · Preview with sample information", kind: "desktop" as const },
  { label: "Staff tools", src: "/images/projects/goplay-staff.webp", width: 1348, height: 926, alt: "GoPlay staff workspace for managing family accounts and registrations, using sample information", caption: "GoPlay staff interface · Preview with sample information", kind: "desktop" as const },
  { label: "Fundraising", src: "/images/projects/goplay-fundraiser-mobile.webp", width: 351, height: 760, alt: "Mobile preview of a public Round Rock SC player fundraising page with sample player information", caption: "Public player fundraising page · Mobile preview with sample information", kind: "mobile" as const },
];
const novaScreens = [
  { label: "Website", src: "/images/projects/novanook-website.webp", width: 750, height: 515, alt: "NovaNook homepage with the Your books. An entire world. headline and illustrated library", caption: "NovaNook · Website design and development", kind: "desktop" as const },
  { label: "Library rooms", src: "/images/projects/novanook-library.webp", width: 1600, height: 1067, alt: "NovaNook Wizard’s Keep library with illustrated bookshelves, warm lighting, and a personal book collection", caption: "Actual NovaNook library view · Example book collection", kind: "desktop" as const },
  { label: "Book collection", src: "/images/projects/novanook-collection.webp", width: 1400, height: 758, alt: "NovaNook book collection arranged on wooden grid shelves", caption: "Actual NovaNook shelf view · Example book collection", kind: "desktop" as const },
];

export default function HomePage() {
  return (
    <div className="geofox-home">
      <HomeAuthReturn />
      <a className="gf-skip" href="#main-content">Skip to content</a>
      <header className="gf-header"><div className="gf-container gf-header-inner"><a className="gf-brand" href="/" aria-label="Geofox Apps home"><span className="gf-brand-mark"><GeofoxMark /></span><span>geofox<span className="gf-brand-suffix">apps</span></span></a><HomeNavigation /></div></header>
      <main id="main-content" tabIndex={-1}>
        <section className="gf-hero-wrap" aria-labelledby="hero-title">
          <div className="gf-container gf-hero">
            <div className="gf-hero-copy">
              <p className="gf-eyebrow">INDEPENDENT STUDIO. REAL POSSIBILITIES.</p>
              <h1 id="hero-title">Your next idea.<br /><span>Beautifully</span><br className="gf-hero-break" /> built.</h1>
              <p className="gf-hero-description">Custom websites, apps, and connected systems for people and businesses ready to build something of their own.</p>
              <div className="gf-hero-actions"><a className="gf-button" href="#contact">Let’s build your project</a><a className="gf-button gf-button-outline" href="#work">Explore the work</a></div>
              <div className="gf-hero-byline"><span className="gf-byline-mark" aria-hidden="true"><GeofoxMark /></span><p>Thoughtfully designed. Personally built.<br /><strong>Work directly with founder Janna Palacios.</strong></p></div>
            </div>
            <div className="gf-hero-work" aria-label="A look at projects built by Geofox">
              <div className="gf-hero-grid" aria-hidden="true" />
              <a className="gf-hero-window gf-hero-club" href="#round-rock-sc" aria-label="Explore the Round Rock SC project"><div className="gf-window-bar"><span className="gf-window-dots" aria-hidden="true"><i /><i /><i /></span><span>Round Rock SC</span><span className="gf-window-label">WEBSITE</span></div><Image src="/images/projects/round-rock-sc.webp" width={1363} height={936} alt="Round Rock SC website built by Geofox" loading="eager" fetchPriority="high" unoptimized /></a>
              <a className="gf-hero-window gf-hero-nova" href="#novanook" aria-label="Explore NovaNook, a Geofox-owned product"><div className="gf-mini-brand"><Image src="/images/novanook/novanook-icon.svg" alt="" width={25} height={27} unoptimized /><Image src="/images/novanook/novanook-wordmark-black.svg" alt="NovaNook" width={112} height={20} unoptimized /><span>OUR PRODUCT</span></div><Image className="gf-hero-nova-screen" src="/images/projects/novanook-website.webp" width={750} height={515} alt="NovaNook website homepage with the Your books. An entire world. headline" loading="eager" unoptimized /></a>
              <div className="gf-hero-caption"><span>From the first impression<br /><strong>to everything behind it.</strong></span><span className="gf-caption-mark" aria-hidden="true"><Icon name="layers" size={25} /></span></div>
            </div>
          </div>
          <div className="gf-container gf-capability-strip"><p>GOOD DESIGN.<br /><strong>USEFUL TECHNOLOGY.</strong></p><span>Websites & brands</span><span>Apps & digital products</span><span>Portals & operations</span><span>Connected workflows</span></div>
        </section>

        <section id="services" className="gf-container gf-section gf-services" aria-labelledby="services-title">
          <div className="gf-section-heading"><div><p className="gf-eyebrow">WHAT WE CAN BUILD TOGETHER</p><h2 id="services-title">Made for your goals.<br /><span>Built around your people.</span></h2></div><p>Starting fresh, rethinking your website, or simplifying the work behind the scenes? Let’s make the pieces work together.</p></div>
          <div className="gf-services-grid">{services.map(service => <article className="gf-service" key={service.title}><span className="gf-service-icon"><Icon name={service.icon} size={24} /></span><h3>{service.title}</h3><p>{service.description}</p><ul aria-label={`${service.title} Examples`}>{service.examples.map(example => <li key={example}>{example}</li>)}</ul></article>)}</div>
          <div className="gf-services-note"><p>You don’t need a finished plan to start. A problem to solve is a good beginning.</p><a className="gf-text-link" href="#contact">Tell me what you have in mind</a></div>
        </section>

        <section id="work" className="gf-work-wrap" aria-labelledby="work-title">
          <div className="gf-container gf-section gf-work">
            <div className="gf-section-heading"><div><p className="gf-eyebrow">SELECTED WORK</p><h2 id="work-title">Ideas with a life<br /><span>outside the drawing board.</span></h2></div><p>A Geofox-owned product and a client project. Different audiences, different challenges, the same care for the whole experience.</p></div>
            <article id="round-rock-sc" className="gf-case gf-case-club" aria-labelledby="rrsc-title">
              <div className="gf-case-visual"><ProjectGallery id="club" screens={clubScreens} /></div>
              <div className="gf-case-copy"><p className="gf-project-type">CLIENT PROJECT</p><div className="gf-case-brand"><Image src="/images/projects/round-rock-sc-crest.png" width={49} height={51} alt="Round Rock SC crest" unoptimized /><h3 id="rrsc-title">Round Rock SC</h3></div><h4>A whole club.<br />One connected experience.</h4><p>A new digital home for the club, connected to the tools that help players, families, and staff take the next step.</p><ul className="gf-case-features"><li><Icon name="check" size={17} />Club website, programs, and storytelling</li><li><Icon name="check" size={17} />GoPlay player, family, and staff portals</li><li><Icon name="check" size={17} />Registrations, payments, and fundraising</li></ul><div className="gf-project-tags"><span>Website design</span><span>Development</span><span>Club systems</span></div><a className="gf-text-link" href="https://roundrock-sc.vercel.app/" target="_blank" rel="noopener noreferrer">Explore the club website<span className="gf-sr-only"> (opens in a new tab)</span></a><p className="gf-ownership">Round Rock SC is a separate business owned by Janna Palacios. Its website and connected club systems were created through Geofox Apps.</p></div>
            </article>
            <article id="novanook" className="gf-case gf-case-nova" aria-labelledby="novanook-title">
              <div className="gf-case-visual"><ProjectGallery id="nova" screens={novaScreens} /></div>
              <div className="gf-case-copy"><p className="gf-project-type">A GEOFOX-OWNED PRODUCT</p><div className="gf-case-brand gf-nova-brand"><Image src="/images/novanook/novanook-icon.svg" width={42} height={45} alt="" unoptimized /><h3 id="novanook-title"><Image src="/images/novanook/novanook-wordmark-black.svg" alt="NovaNook" width={218} height={39} unoptimized /></h3></div><h4>Your books.<br />Your own little world.</h4><p>A digital library that makes organizing books, following reading progress, and discovering a reading community feel personal.</p><ul className="gf-case-features"><li><Icon name="check" size={17} />Personal collections and themed libraries</li><li><Icon name="check" size={17} />Reading stats, goals, and rewards</li><li><Icon name="check" size={17} />Connected product and support experiences</li></ul><div className="gf-project-tags"><span>Product design</span><span>App development</span><span>User experience</span></div><a className="gf-text-link" href="https://www.mynovanook.com/" target="_blank" rel="noopener noreferrer">Explore NovaNook<span className="gf-sr-only"> (opens in a new tab)</span></a><p className="gf-ownership">NovaNook is created, owned, and operated by GEOFOX APPS LLC.</p></div>
            </article>
          </div>
        </section>

        <section id="about" className="gf-about-wrap" aria-labelledby="about-title"><div className="gf-container gf-about"><div className="gf-about-heading"><p className="gf-eyebrow">THE PERSON BEHIND GEOFOX</p><h2 id="about-title">A builder’s mindset.<br /><span>An owner’s perspective.</span></h2><div className="gf-founder"><span className="gf-founder-mark"><GeofoxMark /></span><div><strong>Janna Palacios</strong><span>Founder, Geofox Apps</span></div></div></div><div className="gf-about-copy"><p>I build the kind of digital experiences I’ve needed as a business owner: a website that tells the right story, an app that people enjoy using, and systems that make everyday work easier.</p><p>Creating NovaNook and the website and club systems for Round Rock SC brings together the parts of the work I care about most: thoughtful design, useful technology, and attention to the details.</p><p>When you work with Geofox, you work directly with me. We’ll connect your idea to a clear plan and build an experience that fits your goals.</p><a className="gf-about-link" href="https://jannarenae.com/" target="_blank" rel="noopener noreferrer">More about my work<span className="gf-sr-only"> (opens in a new tab)</span></a></div></div></section>

        <section id="process" className="gf-container gf-section gf-process" aria-labelledby="process-title">
          <div className="gf-section-heading"><div><p className="gf-eyebrow">HOW WE’LL WORK TOGETHER</p><h2 id="process-title">A clear path.<br /><span>Room for your ideas.</span></h2></div><p>Good projects start with understanding what you need. The process stays collaborative, from the first conversation to the final details.</p></div>
          <div className="gf-process-grid"><article><span className="gf-process-icon"><Icon name="message" size={25} /></span><h3>Find the right direction.</h3><p>We’ll talk through your goals, audience, priorities, and budget, then define a scope that makes sense.</p></article><article><span className="gf-process-icon"><Icon name="layers" size={25} /></span><h3>Bring it to life.</h3><p>Design and development come together, with opportunities to review the work and refine the experience.</p></article><article><span className="gf-process-icon"><Icon name="check" size={25} /></span><h3>Get ready for what’s next.</h3><p>We’ll check the details, prepare for launch, and talk through the handoff and any ongoing needs.</p></article></div>
          <div className="gf-faq"><h3>A few things you might be wondering.</h3><div className="gf-faq-list"><details><summary>Can you improve something I already have?<Icon name="plus" size={19} /></summary><p>Yes. A project can start with an existing website, app, or workflow. Share what’s working, what isn’t, and what you’d like to change so we can find the right starting point.</p></details><details><summary>Do I need a full brief before reaching out?<Icon name="plus" size={19} /></summary><p>No. You can bring a detailed plan, an early idea, or a problem you want to solve. We can use the first conversation to clarify what you need.</p></details><details><summary>How are pricing and timing decided?<Icon name="plus" size={19} /></summary><p>Each project is scoped individually. The features, content, integrations, and level of support all shape the quote and schedule. Share your ideal timing and budget, even if they’re still flexible.</p></details></div></div>
        </section>

        <section id="contact" className="gf-contact-wrap" aria-labelledby="contact-title"><div className="gf-container gf-contact"><div className="gf-contact-copy"><p className="gf-eyebrow">LET’S MAKE SOMETHING USEFUL</p><h2 id="contact-title">What would you<br /><span>like to build?</span></h2><p>A new idea. A better website. A system that makes your work easier. Tell me a little about your project and where you’d like to take it.</p><div className="gf-contact-note"><Icon name="message" size={21} /><p>For individuals, founders, businesses, and organizations.</p></div><div className="gf-product-support"><strong>Need help with a Geofox product?</strong><p>Visit the <a href="/support">support center</a> for app and account questions.</p></div></div><div className="gf-contact-panel"><ProjectInquiry /></div></div></section>
      </main>

      <footer className="gf-footer"><div className="gf-container"><div className="gf-footer-top"><div><a className="gf-brand" href="/" aria-label="Geofox Apps home"><span className="gf-brand-mark"><GeofoxMark /></span><span>geofox<span className="gf-brand-suffix">apps</span></span></a><p>Thoughtful design. Useful technology.<br />Possibilities, brought to life.</p></div><nav aria-label="Footer navigation"><a href="#services">Services</a><a href="#work">Selected work</a><a href="#about">About Geofox</a><a href="#contact">Start a project</a><a href="/support">Product support</a><a href="/admin/login">Hub sign in</a></nav></div><div className="gf-footer-bottom"><p>© {new Date().getFullYear()} GEOFOX APPS LLC. All rights reserved.</p><span>Designed with purpose. Built by Geofox.</span></div></div></footer>
    </div>
  );
}
