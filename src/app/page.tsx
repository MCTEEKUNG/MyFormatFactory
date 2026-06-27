import { FileImage, FileVideo, Gamepad2, Images, FileType, FileText, FileOutput } from "lucide-react";

export default function HomePage() {
  const features = [
    {
      title: "PDF Fusion",
      description: "Merge DOCX and PDF files into a single master document",
      icon: FileText,
      href: "/pdf-fusion",
      color: "#4285f4",
    },
    {
      title: "PDF to Word",
      description: "Convert PDF to editable DOCX with font detection and page selection",
      icon: FileOutput,
      href: "/pdf-to-docx",
      color: "#2b579a",
    },
    {
      title: "PDF Architect",
      description: "Convert PDF to images or images to PDF with page sorting",
      icon: FileType,
      href: "/pdf-converter",
      color: "#1a73e8",
    },
    {
      title: "Minecraft Icon Maker",
      description: "Generate 64×64 PNG server icons instantly",
      icon: Gamepad2,
      href: "/minecraft-icon",
      color: "#1ea672",
    },
    {
      title: "Video Forge",
      description: "Convert between MP4, MOV, and GIF formats",
      icon: FileVideo,
      href: "/video-converter",
      color: "#d93025",
    },
    {
      title: "GIF Studio",
      description: "Create animated GIFs from multiple images",
      icon: Images,
      href: "/gif-maker",
      color: "#f9ab00",
    },
  ];

  return (
    <div className="animate-m3-fade">
      {/* Hero Section */}
      <div className="text-center mb-16 py-12">
        <h1 className="text-5xl font-medium text-m3-on-surface mb-6 tracking-tight">
          Local Format Factory
        </h1>
        <p className="text-xl text-m3-on-surface-variant max-w-2xl mx-auto leading-relaxed">
          The simplest way to convert your files locally. Private, fast, and beautiful.
        </p>
        
        {/* Search-like Bar Mockup (Google Drive style) */}
        <div className="mt-10 max-w-2xl mx-auto relative">
          <div className="flex items-center bg-m3-surface-variant rounded-full px-6 py-4 border border-transparent focus-within:bg-white focus-within:shadow-md focus-within:border-m3-outline-variant transition-all cursor-default">
            <FileType className="text-m3-on-surface-variant mr-4" size={20} />
            <span className="text-m3-on-surface-variant text-lg">Search for tools or drop files here...</span>
          </div>
        </div>
      </div>

      {/* Features Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {features.map((feature, index) => (
          <a
            key={index}
            href={feature.href}
            className="m3-card m3-card-elevated no-underline flex flex-col items-center text-center group"
          >
            <div
              className="w-16 h-16 rounded-2xl mb-6 flex items-center justify-center transition-transform group-hover:scale-110"
              style={{
                background: `${feature.color}15`,
              }}
            >
              <feature.icon size={32} color={feature.color} />
            </div>
            <h3 className="text-xl font-medium text-m3-on-surface mb-3">
              {feature.title}
            </h3>
            <p className="text-sm text-m3-on-surface-variant leading-normal px-2">
              {feature.description}
            </p>
          </a>
        ))}
      </div>

      {/* How it Works - Modernized Section */}
      <div className="mt-24 text-center">
        <h2 className="text-3xl font-medium text-m3-on-surface mb-12 tracking-tight">
          How it works
        </h2>
        
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 relative">
          {[
            { 
              step: 'Upload', 
              desc: 'Select or drag your files into the workspace',
              icon: FileImage, 
              color: 'bg-[#e8f0fe] text-[#1a73e8]' 
            },
            { 
              step: 'Sort', 
              desc: 'Arrange your pages or frames in the perfect order',
              icon: Images, 
              color: 'bg-[#e6f4ea] text-[#1ea672]' 
            },
            { 
              step: 'Convert', 
              desc: 'Our local engine transforms your files instantly',
              icon: FileType, 
              color: 'bg-[#fef7e0] text-[#f9ab00]' 
            },
            { 
              step: 'Download', 
              desc: 'Save your finished high-quality exports',
              icon: FileVideo, 
              color: 'bg-[#fce8e6] text-[#d93025]' 
            }
          ].map((item, idx) => (
            <div key={idx} className="flex flex-col items-center group relative">
              <div className={`w-20 h-20 rounded-3xl ${item.color} flex items-center justify-center mb-6 shadow-sm group-hover:scale-110 transition-transform duration-300`}>
                <item.icon size={32} />
              </div>
              <h3 className="text-lg font-medium text-m3-on-surface mb-2">
                {item.step}
              </h3>
              <p className="text-sm text-m3-on-surface-variant leading-relaxed px-4">
                {item.desc}
              </p>
              
              {/* Optional: Connecting Arrow for Desktop */}
              {idx < 3 && (
                <div className="hidden md:block absolute top-10 -right-4 translate-x-1/2 opacity-20 group-hover:opacity-40 transition-opacity">
                   <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
