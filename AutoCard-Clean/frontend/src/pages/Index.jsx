import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import iso9001Img from "../assets/TECHWARE-AUTOMATION-INDIA-ISO-9001-2015-Final (1).png";
import iso14001Img from "../assets/TECHWARE-AUTOMATION-INDIA-ISO-14001-2015-Final.png";
import iso45001Img from "../assets/TECHWARE-AUTOMATION-INDIA-ISO-45001-2018-Final.png";
import Navbar from "../components/Navbar.jsx";
import HeroSection from "../components/HeroSection.jsx";
import AboutSection from "../components/AboutSection.jsx";
import ServicesSection from "../components/ServicesSection.jsx";
import MachinesSection from "../components/MachinesSection.jsx";
import LiveDemoSection from "../components/LiveDemoSection.jsx";
import BenefitsSection from "../components/BenefitsSection.jsx";
import IndustriesSection from "../components/IndustriesSection.jsx";
import ContactSection from "../components/ContactSection.jsx";
import Footer from "../components/Footer.jsx";


const isoCertificates = [
  { code: "ISO 9001:2015", title: "Quality Management", img: iso9001Img },
  { code: "ISO 14001:2015", title: "Environmental Management", img: iso14001Img },
  { code: "ISO 45001:2018", title: "Occupational Health & Safety", img: iso45001Img },
];

const Index = () => {
  const [activeIsoIdx, setActiveIsoIdx] = useState(0);
  const currentIso = isoCertificates[activeIsoIdx];
  const scrollIso = (dir) => {
    setActiveIsoIdx((prev) => (prev + dir + isoCertificates.length) % isoCertificates.length);
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <HeroSection />
      <AboutSection />
      <section className="py-20 bg-secondary/20 border-y border-border/60">
        <div className="container mx-auto px-4 max-w-6xl space-y-8">
          <div className="text-center max-w-2xl mx-auto">
            <span className="text-xs font-bold uppercase tracking-widest text-primary">
              CERTIFICATIONS
            </span>
            <h2 className="font-display text-3xl lg:text-4xl font-bold mt-2 text-foreground">
              Our ISO <span className="text-primary">Certifications</span>
            </h2>
            <p className="text-sm text-muted-foreground mt-2">
              Globally certified for Quality, Environmental Management, and Occupational Health &amp; Safety.
            </p>
          </div>

          <div className="mx-auto w-full max-w-[900px] rounded-2xl border border-border bg-background overflow-hidden shadow-sm">
            <div className="relative w-full bg-white overflow-hidden">
              <img
                key={currentIso.code}
                src={currentIso.img}
                alt={`${currentIso.code} - ${currentIso.title}`}
                className="w-full h-auto object-contain block"
              />
              <button
                type="button"
                onClick={() => scrollIso(-1)}
                className="absolute left-3 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full border border-border bg-background/90 hover:bg-background shadow-md flex items-center justify-center text-foreground transition-colors cursor-pointer"
                aria-label="Previous ISO Certificate"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => scrollIso(1)}
                className="absolute right-3 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full border border-border bg-background/90 hover:bg-background shadow-md flex items-center justify-center text-foreground transition-colors cursor-pointer"
                aria-label="Next ISO Certificate"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
            <div className="p-4 border-t border-border flex flex-col items-center justify-center gap-2 text-center">
              <div>
                <div className="text-sm font-bold text-foreground">{currentIso.code}</div>
                <div className="text-xs text-muted-foreground">{currentIso.title}</div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <ServicesSection />
      <MachinesSection />
      
      <LiveDemoSection />
      <BenefitsSection />
      <IndustriesSection />
      <ContactSection />
      <Footer />
    </div>
  );
};

export default Index;
