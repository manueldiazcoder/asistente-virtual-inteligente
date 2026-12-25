import { Link } from "react-router-dom";
import { MessageSquare } from "lucide-react";
import { useState } from "react";
import { useActiveProfile } from "../../profiles/index.ts";
import ProfileSwitcher from "../components/ProfileSwitcher.tsx";

export default function Home() {
  const [showInfo, setShowInfo] = useState(true);
  const profile = useActiveProfile();

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-4">
      {/* Selector de perfiles (P1): visible en todas las vistas */}
      <div className="absolute top-4 right-4 z-30">
        <ProfileSwitcher />
      </div>

      <div className="text-center max-w-2xl">
        <div className="mb-8 flex justify-center">
          <div className="bg-white rounded-full p-6 shadow-lg border border-gray-200">
            <MessageSquare size={64} className="text-gray-700" />
          </div>
        </div>

        <h1 className="text-5xl md:text-6xl font-bold text-gray-900 mb-4">
          {profile.name}
        </h1>
        <p className="text-xl text-gray-600 mb-8">{profile.tagline}</p>

        <div className="space-y-4">
          <p className="text-gray-700 text-base leading-relaxed">
            {profile.description}
          </p>
        </div>

        <Link
          to="/chat"
          className="mt-12 inline-block px-8 py-4 bg-blue-600 text-white font-bold rounded-lg hover:bg-blue-700 transition-colors shadow-lg hover:shadow-xl"
        >
          Ir al Chat
        </Link>
      </div>

      {/* Info Modal */}
      {showInfo && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-lg w-full">
            <h2 className="text-2xl font-bold text-gray-900 mb-4 text-center">
              {profile.aboutTitle}
            </h2>
            <div className="space-y-4 text-gray-700">
              {profile.about.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
            <div className="mt-6 flex justify-center">
              <button
                onClick={() => setShowInfo(false)}
                className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-md hover:shadow-lg"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
