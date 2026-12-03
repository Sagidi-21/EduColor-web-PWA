import { useMemo, useState } from "react";
import {
  getActivities,
  getCurriculumBlocks,
  getGrades,
  getSubjects,
} from "../../core/content/catalog";
import type {
  ActivityDifficulty,
  CurriculumLevelId,
  ActivityManifest,
  GradeId,
} from "../../core/content/contracts";
import { canLaunchActivity } from "../../core/content/engine-registry";
import { useClassProfile } from "../../core/context/ClassProfileContext";
import { useSchoolAuth } from "../../core/context/SchoolAuthContext";
import { isDemoActivityAllowed } from "../../core/demo/demoMode";
import { useViewTransition } from "../../core/transition/ViewTransitionContext";
import { useExerciseSession } from "./ExerciseSessionContext";
import { CatalogFilterBar } from "./CatalogFilterBar";
import { DifficultyReveal } from "./components/DifficultyReveal";
import { getCurriculumLevelsForGrade, getDifficultyStars, getStarsForLevel } from "./levelSelect";
import "./MatematicasCatalogScreen.css";
import fondoImg from "../../assets/catalogo-fondo.png";

interface Props {
  initialGradeId: GradeId;
  onBack: () => void;
  demoMode?: boolean;
}

export function MatematicasCatalogScreen({ initialGradeId, onBack, demoMode = false }: Props) {
  const { profile } = useClassProfile();
  const { schoolRole, familyGradeId, familyActivityIds } = useSchoolAuth();
  const isFamily = schoolRole === "family";
  const { launchSession, catalogGradeId, setCatalogGradeId } = useExerciseSession();
  const { navigate } = useViewTransition();
  const subjects = getSubjects();
  const [subjectId, setSubjectId] = useState(subjects[0].id);
  // ViewTransition remonta el catálogo al salir del ejercicio: preferir el curso
  // que se estaba usando (p. ej. 1.º) frente al del aula por defecto.
  // Familia: curso fijado al alta (F3).
  const lockedGradeId = isFamily ? (familyGradeId ?? initialGradeId) : null;
  const [gradeId, setGradeId] = useState(() => lockedGradeId ?? catalogGradeId ?? initialGradeId);
  const effectiveGradeId = lockedGradeId ?? gradeId;
  const [blockId, setBlockId] = useState<string>("");
  const [selected, setSelected] = useState<ActivityManifest | null>(null);
  const [difficulty, setDifficulty] = useState<ActivityDifficulty>("easy");
  const [levelId, setLevelId] = useState<CurriculumLevelId | null>(null);
  const [popupShrinking, setPopupShrinking] = useState(false);
  const grades = getGrades(subjectId).filter((grade) =>
    lockedGradeId ? grade.id === lockedGradeId : true,
  );
  const allowedSet = useMemo(
    () => (isFamily ? new Set(familyActivityIds ?? []) : null),
    [isFamily, familyActivityIds],
  );
  // Familia: el desplegable de bloque solo lista temas con ≥1 ejercicio autorizado.
  const blocks = useMemo(() => {
    const allBlocks = getCurriculumBlocks(subjectId, effectiveGradeId);
    if (!allowedSet) return allBlocks;
    return allBlocks.filter((block) =>
      getActivities({
        subjectId,
        gradeId: effectiveGradeId,
        curriculumBlockId: block.id,
      }).some((activity) => allowedSet.has(activity.id)),
    );
  }, [allowedSet, subjectId, effectiveGradeId]);
  const effectiveBlockId = blockId && blocks.some((block) => block.id === blockId) ? blockId : "";
  const visibleBlocks = effectiveBlockId
    ? blocks.filter((block) => block.id === effectiveBlockId)
    : blocks;
  const gradeTitle = grades.find((grade) => grade.id === effectiveGradeId)?.title ?? "Primaria";
  const activityGroups = visibleBlocks
    .map((block) => ({
      block,
      activities: getActivities({
        subjectId,
        gradeId: effectiveGradeId,
        curriculumBlockId: block.id,
      }).filter((activity) => !allowedSet || allowedSet.has(activity.id)),
    }))
    .filter((group) => group.activities.length > 0);

  const launchExercise = () => {
    if (!selected) return;
    if (allowedSet && !allowedSet.has(selected.id)) return;
    const diffStars = levelId ? getStarsForLevel(levelId) : getDifficultyStars(difficulty);
    launchSession({
      activity: selected,
      difficulty,
      levelId: levelId ?? undefined,
      gradeId: effectiveGradeId,
      gradeTitle,
      className: profile.className,
      mascotUrl: profile.mascotUrl,
      difficultyStars: diffStars,
    });
    setSelected(null);
    setPopupShrinking(false);
    navigate("exercise", "right");
  };

  return (
    <div className="mat">
      <img src={fondoImg} alt="" className="catalogo-fondo-img" />
      <header className="mat__header">
        <button className="mat__back-btn" onClick={onBack}>
          ← Inicio
        </button>
        <div className="mat__title-area">
          <span className="mat__subject">
            {subjects.find((subject) => subject.id === subjectId)?.title}
          </span>
          <span className="mat__grade">
            <span className="mat__grade-title">{gradeTitle}</span>
            <span className="mat__grade-separator"> — </span>
            <span className="mat__class-name">{profile.className}</span>
          </span>
        </div>
        <span className="mat__mode-badge">🖥️ Pizarra Digital</span>
        {profile.mascotUrl && <img src={profile.mascotUrl} alt="" className="mat__header-mascot" />}
      </header>

      <div className="mat__body">
        <div className="mat__filters-dock">
          <CatalogFilterBar
            subjects={subjects}
            grades={grades}
            blocks={blocks}
            subjectId={subjectId}
            gradeId={effectiveGradeId}
            blockId={effectiveBlockId}
            onSubjectChange={(id) => setSubjectId(id)}
            onGradeChange={(id) => {
              if (lockedGradeId) return;
              setGradeId(id);
              setCatalogGradeId(id);
              setBlockId("");
            }}
            onBlockChange={setBlockId}
          />
        </div>

        <div className="mat__scroll">
          {isFamily && (familyActivityIds?.length ?? 0) === 0 ? (
            <p className="mat__section-title" role="status">
              Todavía no tienes ejercicios asignados. Cuando el colegio los abra, aparecerán aquí.
            </p>
          ) : null}
          {activityGroups.map(({ block, activities }) => (
            <section key={block.id} className="mat__section">
              <h2 className="mat__section-title">
                {block.description} — {block.title}
              </h2>
              <div className="mat__activities">
                {activities.map((activity) => {
                  const demoLocked = demoMode && !isDemoActivityAllowed(activity.id);
                  const familyLocked = Boolean(allowedSet && !allowedSet.has(activity.id));
                  const launchable = canLaunchActivity(activity) && !demoLocked && !familyLocked;
                  return (
                    <button
                      key={activity.id}
                      className={`activity-card edu-glow ${launchable ? "" : "activity-card--soon edu-glow--soon"}`}
                      disabled={!launchable}
                      onClick={() => {
                        if (!launchable) return;
                        setSelected(activity);
                        setDifficulty("easy");
                        if (
                          activity.engineId === "counting" ||
                          activity.engineId === "tresSumandos"
                        ) {
                          setLevelId(getCurriculumLevelsForGrade(activity, effectiveGradeId)[0]!);
                        } else {
                          setLevelId(null);
                        }
                      }}
                    >
                      <span className="activity-card__icon">
                        {activity.boardCard?.icon ?? "🔢"}
                      </span>
                      <span className="activity-card__title">{activity.title}</span>
                      <span className="activity-card__desc">{activity.description}</span>
                      {demoLocked ? (
                        <span className="activity-card__soon">No disponible en DEMO</span>
                      ) : familyLocked ? (
                        <span className="activity-card__soon">No asignado</span>
                      ) : (
                        !launchable && <span className="activity-card__soon">En migración PWA</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>

      {selected && (
        <DifficultyReveal
          activity={selected}
          gradeId={gradeId}
          selectedDifficulty={difficulty}
          selectedLevelId={levelId}
          onSelectDifficulty={(diff, lvlId) => {
            setDifficulty(diff);
            setLevelId(lvlId);
          }}
          onStart={() => {
            if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
              launchExercise();
            } else {
              setPopupShrinking(true);
            }
          }}
          onClose={() => setSelected(null)}
          isShrinking={popupShrinking}
          onAnimationEnd={() => {
            if (popupShrinking) launchExercise();
          }}
        />
      )}
    </div>
  );
}
