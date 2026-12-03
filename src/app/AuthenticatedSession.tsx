import { ExerciseSessionProvider } from "../features/matematicas/ExerciseSessionContext";
import { ExerciseView } from "../features/matematicas/ExerciseView";
import { ConfiguracionScreen } from "../features/configuracion/ConfiguracionScreen";
import { ProfesoradoScreen } from "../features/profesorado/ProfesoradoScreen";
import { FamiliasScreen } from "../features/familias/FamiliasScreen";
import { FamilySessionGate } from "../features/familias/FamilySessionGate";
import { HomeScreen } from "../features/home/HomeScreen";
import { MatematicasCatalogScreen } from "../features/matematicas/MatematicasCatalogScreen";
import { FichaGeneratorScreen } from "../features/ficha/FichaGeneratorScreen";
import { ViewTransition } from "../core/transition/ViewTransition";
import { useSchoolAuth } from "../core/context/SchoolAuthContext";

/**
 * Sesión ya dentro de la app (owner/docente/family/DEMO): home y catálogo.
 * Sin lógica de login; solo el árbol de vistas post-gate.
 */
export function AuthenticatedSession({
  initialGradeId,
  demoMode,
  onOpenSchoolAccess,
  onExitDemo,
  onBackToAdmin,
}: {
  initialGradeId: "grade-1" | "grade-2";
  demoMode: boolean;
  onOpenSchoolAccess: () => void;
  onExitDemo: () => void;
  onBackToAdmin?: () => void;
}) {
  const { schoolRole, familyGradeId } = useSchoolAuth();
  const isFamily = schoolRole === "family";
  const catalogGradeId = isFamily && familyGradeId ? familyGradeId : initialGradeId;

  return (
    <FamilySessionGate>
      <ExerciseSessionProvider>
        <ViewTransition
          initialView="home"
          views={{
            home: ({ navigate }) => (
              <HomeScreen
                onNavigate={navigate}
                onOpenSchoolAccess={onOpenSchoolAccess}
                demoMode={demoMode}
                onExitDemo={onExitDemo}
                onBackToAdmin={onBackToAdmin}
              />
            ),
            configuration: ({ navigate }) =>
              demoMode || isFamily ? (
                <HomeScreen onNavigate={navigate} demoMode={demoMode} onExitDemo={onExitDemo} />
              ) : (
                <ConfiguracionScreen
                  onBack={() => navigate("home", "left")}
                  onNavigate={navigate}
                />
              ),
            profesorado: ({ navigate }) =>
              demoMode || isFamily ? (
                <HomeScreen onNavigate={navigate} demoMode={demoMode} onExitDemo={onExitDemo} />
              ) : (
                <ProfesoradoScreen onBack={() => navigate("configuration", "left")} />
              ),
            familias: ({ navigate }) =>
              demoMode || isFamily ? (
                <HomeScreen onNavigate={navigate} demoMode={demoMode} onExitDemo={onExitDemo} />
              ) : (
                <FamiliasScreen onBack={() => navigate("configuration", "left")} />
              ),
            mathematics: ({ navigate }) => (
              <MatematicasCatalogScreen
                initialGradeId={catalogGradeId}
                onBack={() => navigate("home", "left")}
                demoMode={demoMode}
              />
            ),
            generator: ({ navigate }) =>
              isFamily ? (
                <HomeScreen onNavigate={navigate} demoMode={demoMode} onExitDemo={onExitDemo} />
              ) : (
                <FichaGeneratorScreen
                  initialGradeId={initialGradeId}
                  onBack={() => navigate("home", "left")}
                  demoMode={demoMode}
                />
              ),
            exercise: ({ navigate }) => (
              <ExerciseView onExit={() => navigate("mathematics", "left")} />
            ),
          }}
        />
      </ExerciseSessionProvider>
    </FamilySessionGate>
  );
}
