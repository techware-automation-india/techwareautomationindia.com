import { useState } from "react";
import { Award, Maximize2, ShieldCheck, X } from "lucide-react";
import Navbar from "../components/Navbar.jsx";
import Footer from "../components/Footer.jsx";
import iso9001Img from "../assets/TECHWARE-AUTOMATION-INDIA-ISO-9001-2015-Final (1).png";
import iso14001Img from "../assets/TECHWARE-AUTOMATION-INDIA-ISO-14001-2015-Final.png";
import iso45001Img from "../assets/TECHWARE-AUTOMATION-INDIA-ISO-45001-2018-Final.png";

const certificates = [
  {
    code: "ISO 9001:2015",
    title: "Quality Management System",
    description:
      "Certified for consistent product quality, precision engineering, and customer-focused manufacturing.",
    img: iso9001Img,
    accent: "text-blue-600 bg-blue-500/10 border-blue-500/20",
  },
  {
    code: "ISO 14001:2015",
    title: "Environmental Management System",
    description:
      "Committed to sustainable operations, waste reduction, and environmentally responsible automation.",
    img: iso14001Img,
    accent: "text-emerald-600 bg-emerald-500/10 border-emerald-500/20",
  },
  {
    code: "ISO 45001:2018",
    title: "Occupational Health & Safety",
    description:
      "Maintaining the highest workplace safety and health standards across all engineering and assembly sites.",
    img: iso45001Img,
    accent: "text-amber-600 bg-amber-500/10 border-amber-500/20",
  },
];

const IsoCertifications = () => {
  const [fullscreenCert, setFullscreenCert] = useState(null);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <Navbar />
      <main className="flex-1 pt-24 pb-20">
        <div className="container mx-auto px-4 max-w-4xl">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-semibold mb-3">
              <ShieldCheck className="h-3.5 w-3.5" />
              ISO Certified Excellence
            </div>
            <h1 className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-foreground">
              Our ISO Certifications
            </h1>
            <p className="text-sm text-muted-foreground mt-2">
              Techware Automation India is globally certified for quality, environmental responsibility, and workplace safety.
            </p>
          </div>

          <div className="space-y-12">
            {certificates.map((cert) => (
              <div
                key={cert.code}
                className="rounded-2xl border border-border bg-background p-5 sm:p-8 shadow-sm space-y-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
                  <div>
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border text-xs font-bold mb-2 ${cert.accent}`}>
                      <Award className="h-4 w-4" />
                      {cert.code}
                    </span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-foreground">
                      {cert.title}
                    </h2>
                    <p className="text-sm text-muted-foreground mt-1">
                      {cert.description}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setFullscreenCert(cert)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground hover:opacity-90 text-xs font-semibold shadow-sm transition-opacity cursor-pointer shrink-0"
                  >
                    <Maximize2 className="h-4 w-4" />
                    <span>View Fullscreen</span>
                  </button>
                </div>

                <div className="relative mx-auto w-full max-w-2xl rounded-xl border border-border bg-white overflow-hidden shadow-xs">
                  <img
                    src={cert.img}
                    alt={`${cert.code} - ${cert.title}`}
                    className="w-full h-auto object-contain block"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>
      <Footer />

      {fullscreenCert && (
        <div
          onClick={() => setFullscreenCert(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-[96vw] h-[95vh] rounded-2xl bg-background border border-border shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-border bg-secondary/30">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-primary" />
                <span className="font-display text-sm font-bold text-foreground">
                  {fullscreenCert.code} — {fullscreenCert.title}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFullscreenCert(null)}
                className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-white flex items-center justify-center p-4">
              <img
                src={fullscreenCert.img}
                alt={`${fullscreenCert.code} - ${fullscreenCert.title}`}
                className="max-h-full w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default IsoCertifications;
