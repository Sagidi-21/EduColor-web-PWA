import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import defaultSchoolBgUrl from "../../assets/demo-school-exterior.jpg";
import { getActivities, getCurriculumBlocks } from "../../core/content/catalog";
import { useSchoolAuth } from "../../core/context/SchoolAuthContext";
import { getActivityManifest } from "../../manifests/content-registry";
import {
  EMAIL_MAX_LEN,
  PASSWORD_MAX_LEN,
  sanitizeEmailInput,
} from "../../platform/supabase/formLimits";
import {
  assignFamilyActivities,
  createFamilyAccount,
  listFamilyAccounts,
  listFamilyAuthorizations,
  normalizeFamilyInitials,
  removeFamilyAccount,
  revokeFamilyActivities,
  setFamilyAccountActive,
  type FamilyAccountRow,
  type FamilyAuthorizationRow,
  type FamilyGradeId,
} from "../../platform/supabase/familyAccounts";
import { avatarTextColor } from "../shared/teacherAvatar";
import "../profesorado/ProfesoradoScreen.css";
import "./FamiliasScreen.css";

function familyChipStyle(color: string | null | undefined): CSSProperties {
  const bg = color && /^#[0-9A-Fa-f]{6}$/.test(color) ? color : "#2563EB";
  return { backgroundColor: bg, color: avatarTextColor(bg) };
}

function gradeLabel(gradeId: FamilyGradeId): string {
  return gradeId === "grade-1" ? "1º Primaria" : "2º Primaria";
}

function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

type DetailUnitGroup = {
  order: number;
  title: string;
  activities: { id: string; title: string; icon?: string }[];
};

function groupAuthorizationsByUnit(
  rows: FamilyAuthorizationRow[],
  gradeId: FamilyGradeId,
): DetailUnitGroup[] {
  const blocks = getCurriculumBlocks("mathematics", gradeId);
  const byBlock = new Map<string, DetailUnitGroup>();
  const orphan: DetailUnitGroup = { order: 999, title: "Otros", activities: [] };

  for (const row of rows) {
    const manifest = getActivityManifest(row.activity_id);
    const title = manifest?.title ?? row.activity_id;
    const icon = manifest?.boardCard?.icon;
    const block =
      blocks.find((item) => (manifest?.curriculumBlockIds ?? []).includes(item.id)) ?? null;

    if (!block) {
      orphan.activities.push({ id: row.activity_id, title, icon });
      continue;
    }

    let group = byBlock.get(block.id);
    if (!group) {
      group = { order: block.order, title: block.title, activities: [] };
      byBlock.set(block.id, group);
    }
    group.activities.push({ id: row.activity_id, title, icon });
  }

  const groups = [...byBlock.values()].sort((a, b) => a.order - b.order);
  if (orphan.activities.length > 0) groups.push(orphan);
  return groups;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("es-ES", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

function BackIcon() {
  return (
    <svg className="prof__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        d="M10 19l-7-7m0 0l7-7m-7 7h18"
      />
    </svg>
  );
}

/**
 * Cuentas casa: alta (F1) + asignación de ejercicios (F2).
 * Misma chrome que Profesorado (nav primary + cards).
 */
export function FamiliasScreen({ onBack }: { onBack: () => void }) {
  const { primarySchool, schoolRole, isOwner, loading: authLoading } = useSchoolAuth();
  const schoolId = primarySchool?.id ?? null;
  const schoolName = primarySchool?.name ?? "Colegio";
  const canManage = isOwner || schoolRole === "teacher";

  const [accounts, setAccounts] = useState<FamilyAccountRow[]>([]);
  const [authorizations, setAuthorizations] = useState<FamilyAuthorizationRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [assignInfo, setAssignInfo] = useState("");
  const [assignError, setAssignError] = useState("");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [initials, setInitials] = useState("");
  const [gradeId, setGradeId] = useState<FamilyGradeId>("grade-1");

  const [assignGrade, setAssignGrade] = useState<FamilyGradeId>("grade-1");
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [selectedActivityIds, setSelectedActivityIds] = useState<string[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [detailAccount, setDetailAccount] = useState<FamilyAccountRow | null>(null);
  const [detailKeepIds, setDetailKeepIds] = useState<string[]>([]);
  const [detailBusy, setDetailBusy] = useState(false);
  const [accountConfirm, setAccountConfirm] = useState<{
    kind: "activate" | "deactivate" | "remove";
    row: FamilyAccountRow;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    if (!info) return;
    const id = window.setTimeout(() => setInfo(""), 10_000);
    return () => window.clearTimeout(id);
  }, [info]);

  const curriculumBlocks = useMemo(
    () => getCurriculumBlocks("mathematics", assignGrade),
    [assignGrade],
  );

  const activitiesByBlock = useMemo(() => {
    return curriculumBlocks.map((block) => ({
      block,
      activities: getActivities({
        subjectId: "mathematics",
        gradeId: assignGrade,
        curriculumBlockId: block.id,
      }).filter((activity) => activity.status === "available" || activity.status === "draft"),
    }));
  }, [assignGrade, curriculumBlocks]);

  const selectedUnit = useMemo(
    () => activitiesByBlock.find((group) => group.block.id === selectedUnitId) ?? null,
    [activitiesByBlock, selectedUnitId],
  );

  const unitActivityIds = useMemo(
    () => selectedUnit?.activities.map((activity) => activity.id) ?? [],
    [selectedUnit],
  );

  const gradeAccounts = useMemo(
    () => accounts.filter((row) => row.grade_id === assignGrade && row.is_active),
    [accounts, assignGrade],
  );

  const authCountByUser = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of authorizations) {
      map.set(row.user_id, (map.get(row.user_id) ?? 0) + 1);
    }
    return map;
  }, [authorizations]);

  const detailAuths = useMemo(() => {
    if (!detailAccount) return [];
    return authorizations.filter((row) => row.user_id === detailAccount.user_id);
  }, [authorizations, detailAccount]);

  const detailGroups = useMemo(() => {
    if (!detailAccount) return [];
    return groupAuthorizationsByUnit(detailAuths, detailAccount.grade_id);
  }, [detailAccount, detailAuths]);

  const detailOriginalIds = useMemo(() => detailAuths.map((row) => row.activity_id), [detailAuths]);

  const detailDirty = useMemo(() => {
    if (detailOriginalIds.length !== detailKeepIds.length) return true;
    const keep = new Set(detailKeepIds);
    return detailOriginalIds.some((id) => !keep.has(id));
  }, [detailOriginalIds, detailKeepIds]);

  const openDetail = (row: FamilyAccountRow) => {
    const ids = authorizations
      .filter((item) => item.user_id === row.user_id)
      .map((item) => item.activity_id);
    setDetailKeepIds(ids);
    setDetailAccount(row);
  };

  const reload = useCallback(async () => {
    if (!schoolId || !canManage) return;
    setBusy(true);
    setError("");
    const [accountsResult, authResult] = await Promise.all([
      listFamilyAccounts(schoolId),
      listFamilyAuthorizations(schoolId),
    ]);
    setBusy(false);
    if (!accountsResult.ok) {
      setError(accountsResult.message);
      setAccounts([]);
    } else {
      setAccounts(accountsResult.accounts);
    }
    if (!authResult.ok) {
      setAssignError(authResult.message);
      setAuthorizations([]);
    } else {
      setAuthorizations(authResult.authorizations);
    }
  }, [schoolId, canManage]);

  useEffect(() => {
    if (!schoolId || !canManage) return;
    let cancelled = false;
    void Promise.all([listFamilyAccounts(schoolId), listFamilyAuthorizations(schoolId)]).then(
      ([accountsResult, authResult]) => {
        if (cancelled) return;
        if (!accountsResult.ok) {
          setError(accountsResult.message);
          setAccounts([]);
        } else {
          setError("");
          setAccounts(accountsResult.accounts);
        }
        if (!authResult.ok) {
          setAssignError(authResult.message);
          setAuthorizations([]);
        } else {
          setAuthorizations(authResult.authorizations);
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [schoolId, canManage]);

  const changeAssignGrade = (next: FamilyGradeId) => {
    setAssignGrade(next);
    setSelectedUnitId(null);
    setSelectedActivityIds([]);
    setSelectedUserIds([]);
    setAssignInfo("");
    setAssignError("");
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!schoolId || !canManage || busy) return;
    setBusy(true);
    setInfo("");
    setError("");
    const chip = normalizeFamilyInitials(initials);
    if (!chip) {
      setBusy(false);
      setError("Iniciales: exactamente 2 letras (A–Z).");
      return;
    }
    const result = await createFamilyAccount({
      schoolId,
      email,
      password,
      gradeId,
      initials: chip,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setInfo(
      `Cuenta creada: ${result.email} · chip ${chip} (${gradeLabel(result.gradeId)}). Envía tú el correo de “clave activada”.`,
    );
    setEmail("");
    setPassword("");
    setInitials("");
    await reload();
  };

  const onAssign = async () => {
    if (!schoolId || !canManage || busy) return;
    setBusy(true);
    setAssignInfo("");
    setAssignError("");
    const result = await assignFamilyActivities({
      schoolId,
      userIds: selectedUserIds,
      activityIds: selectedActivityIds,
    });
    setBusy(false);
    if (!result.ok) {
      setAssignError(result.message);
      return;
    }
    setAssignInfo(
      `Asignado: ${result.inserted} nuevas` +
        (result.already ? ` · ${result.already} ya estaban` : "") +
        (result.invalidUsers ? ` · ${result.invalidUsers} emails omitidos` : "") +
        ".",
    );
    await reload();
  };

  const onRevoke = async () => {
    if (!schoolId || !canManage || busy) return;
    setBusy(true);
    setAssignInfo("");
    setAssignError("");
    const result = await revokeFamilyActivities({
      schoolId,
      userIds: selectedUserIds,
      activityIds: selectedActivityIds,
    });
    setBusy(false);
    if (!result.ok) {
      setAssignError(result.message);
      return;
    }
    setAssignInfo(`Revocado: ${result.deleted} autorizaciones.`);
    await reload();
  };

  const onRevokeFromDetail = async (activityIds: string[]) => {
    if (!schoolId || !canManage || !detailAccount || detailBusy || activityIds.length === 0) return;
    setDetailBusy(true);
    const result = await revokeFamilyActivities({
      schoolId,
      userIds: [detailAccount.user_id],
      activityIds,
    });
    setDetailBusy(false);
    if (!result.ok) {
      setAssignError(result.message);
      return;
    }
    setDetailKeepIds((prev) => prev.filter((id) => !activityIds.includes(id)));
    await reload();
  };

  const onSaveDetailChecks = async () => {
    if (!schoolId || !canManage || !detailAccount || detailBusy || !detailDirty) return;
    const toRevoke = detailOriginalIds.filter((id) => !detailKeepIds.includes(id));
    if (toRevoke.length === 0) return;
    setDetailBusy(true);
    const result = await revokeFamilyActivities({
      schoolId,
      userIds: [detailAccount.user_id],
      activityIds: toRevoke,
    });
    setDetailBusy(false);
    if (!result.ok) {
      setAssignError(result.message);
      return;
    }
    await reload();
  };

  const runAccountConfirm = async () => {
    if (!accountConfirm || confirmBusy) return;
    setConfirmBusy(true);
    setError("");
    setInfo("");
    const { kind, row } = accountConfirm;
    const result =
      kind === "remove"
        ? await removeFamilyAccount(row.membership_id)
        : await setFamilyAccountActive(row.membership_id, kind === "activate");
    setConfirmBusy(false);
    if (!result.ok) {
      setAccountConfirm(null);
      setError(result.detail ? `${result.message} (${result.detail})` : result.message);
      return;
    }
    setAccountConfirm(null);
    if (detailAccount?.membership_id === row.membership_id) {
      setDetailAccount(null);
    }
    setInfo(
      kind === "remove"
        ? `Cuenta eliminada: ${row.email ?? "—"}.`
        : kind === "deactivate"
          ? `Cuenta desactivada: ${row.email ?? "—"}.`
          : `Cuenta activada: ${row.email ?? "—"}.`,
    );
    await reload();
  };

  const nav = (
    <header className="prof__nav">
      <div className="prof__nav-inner">
        <div className="prof__nav-left">
          <button type="button" className="prof__back" onClick={onBack}>
            <BackIcon />
            Configuración
          </button>
          <span className="prof__nav-sep" aria-hidden>
            |
          </span>
          <span className="prof__school-pill">
            <span className="prof__dot prof__dot--ok" />
            {schoolName}
          </span>
        </div>
      </div>
    </header>
  );

  const bgPreview = primarySchool?.background_url || defaultSchoolBgUrl;
  const shellStyle = { ["--fam-bg-image" as string]: `url(${bgPreview})` };

  if (authLoading) {
    return (
      <div className="prof fam fam--atmosphere" style={shellStyle}>
        {nav}
        <p className="prof__muted fam__status">Cargando…</p>
      </div>
    );
  }

  if (!canManage) {
    return (
      <div className="prof fam fam--atmosphere" style={shellStyle}>
        {nav}
        <main className="prof__main fam__main">
          <div className="prof__container">
            <p className="prof__muted">
              Solo el profesorado del colegio puede gestionar estas cuentas.
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="prof fam fam--atmosphere" style={shellStyle}>
      {nav}

      <main className="prof__main fam__main">
        <div className="prof__container">
          <section className="prof__page-header fam__page-header">
            <div>
              <h1 className="prof__title">Cuentas casa</h1>
              <p className="prof__subtitle">
                Alta manual de emails para practicar en casa. Sin invites ni correos de Auth: tú
                avisas de que la clave está activada.
              </p>
            </div>
            <div className="prof__stats">
              <div className="prof__stat">
                <span className="prof__dot prof__dot--ok" />
                <span className="prof__stat-label">Cuentas:</span>
                <span className="prof__stat-value">{accounts.length}</span>
              </div>
            </div>
          </section>

          <section className="prof__card fam__panel">
            <div className="prof__card-head fam__alta-head">
              <div className="prof__card-title-row">
                <div className="prof__card-icon" aria-hidden>
                  <svg
                    className="prof__icon-lg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                    />
                  </svg>
                </div>
                <div>
                  <h2 className="prof__section-title">Alta manual</h2>
                  <p className="prof__section-desc">
                    Email, contraseña, iniciales de chip (2 letras) y curso. El email no puede
                    repetirse en la app.
                  </p>
                </div>
              </div>
              <button
                type="submit"
                form="fam-create-form"
                className="fam__submit fam__submit--head"
                disabled={busy || !schoolId}
              >
                {busy ? "Creando…" : "Crear cuenta"}
              </button>
            </div>

            <form
              id="fam-create-form"
              className="prof__invite-form fam__form"
              onSubmit={(e) => void onSubmit(e)}
              autoComplete="off"
            >
              <div className="fam__grid">
                <label className="prof__field">
                  <span className="prof__label">
                    Email <span className="prof__req">*</span>
                  </span>
                  <input
                    type="email"
                    value={email}
                    maxLength={EMAIL_MAX_LEN}
                    placeholder="padre@ejemplo.com"
                    autoComplete="off"
                    required
                    onChange={(e) => setEmail(sanitizeEmailInput(e.target.value))}
                  />
                </label>
                <label className="prof__field">
                  <span className="prof__label">
                    Contraseña <span className="prof__req">*</span>
                  </span>
                  <input
                    type="text"
                    value={password}
                    maxLength={PASSWORD_MAX_LEN}
                    placeholder="8–24 · mayúscula, número y símbolo"
                    autoComplete="off"
                    required
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <label className="prof__field">
                  <span className="prof__label">
                    Iniciales chip <span className="prof__req">*</span>
                  </span>
                  <input
                    type="text"
                    value={initials}
                    maxLength={2}
                    placeholder="Ej. SG"
                    autoComplete="off"
                    required
                    onChange={(e) =>
                      setInitials(
                        e.target.value
                          .toUpperCase()
                          .normalize("NFD")
                          .replace(/\p{M}/gu, "")
                          .replace(/[^A-Z]/g, "")
                          .slice(0, 2),
                      )
                    }
                  />
                </label>
                <div className="prof__field">
                  <span className="prof__label">
                    Curso <span className="prof__req">*</span>
                  </span>
                  <div className="fam__grade-btns" role="group" aria-label="Curso">
                    <button
                      type="button"
                      className={`fam__grade-btn ${gradeId === "grade-1" ? "fam__grade-btn--active" : ""}`}
                      onClick={() => setGradeId("grade-1")}
                    >
                      1º Primaria
                    </button>
                    <button
                      type="button"
                      className={`fam__grade-btn ${gradeId === "grade-2" ? "fam__grade-btn--active" : ""}`}
                      onClick={() => setGradeId("grade-2")}
                    >
                      2º Primaria
                    </button>
                  </div>
                </div>
              </div>
            </form>

            {info ? (
              <p className="fam__banner fam__banner--ok" role="status">
                {info}
              </p>
            ) : null}
            {error ? (
              <p className="fam__banner fam__banner--err" role="alert">
                {error}
              </p>
            ) : null}
          </section>

          <section className="prof__card fam__panel">
            <div className="prof__card-head">
              <div className="prof__card-title-row">
                <div className="prof__card-icon" aria-hidden>
                  <svg
                    className="prof__icon-lg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
                    />
                  </svg>
                </div>
                <div>
                  <h2 className="prof__section-title">Asignar ejercicios</h2>
                  <p className="prof__section-desc">
                    Elige ejercicios por lección y los emails que podrán practicarlos en casa.
                  </p>
                </div>
              </div>
            </div>

            <div className="fam__assign">
              <div className="fam__assign-grade">
                <span className="prof__label">Curso</span>
                <div className="fam__grade-btns" role="group" aria-label="Curso para asignar">
                  <button
                    type="button"
                    className={`fam__grade-btn ${assignGrade === "grade-1" ? "fam__grade-btn--active" : ""}`}
                    onClick={() => changeAssignGrade("grade-1")}
                  >
                    1º Primaria
                  </button>
                  <button
                    type="button"
                    className={`fam__grade-btn ${assignGrade === "grade-2" ? "fam__grade-btn--active" : ""}`}
                    onClick={() => changeAssignGrade("grade-2")}
                  >
                    2º Primaria
                  </button>
                </div>
              </div>

              <div className="fam__assign-columns">
                <div className="fam__assign-col">
                  <div className="fam__assign-col-head">
                    <h3 className="fam__assign-title">1. Tema y ejercicios</h3>
                    {selectedUnit ? (
                      <button
                        type="button"
                        className="fam__link-btn"
                        onClick={() =>
                          setSelectedActivityIds((prev) => {
                            const allOn = unitActivityIds.every((id) => prev.includes(id));
                            return allOn
                              ? prev.filter((id) => !unitActivityIds.includes(id))
                              : [...new Set([...prev, ...unitActivityIds])];
                          })
                        }
                        disabled={unitActivityIds.length === 0}
                      >
                        {unitActivityIds.length > 0 &&
                        unitActivityIds.every((id) => selectedActivityIds.includes(id))
                          ? "Quitar todos"
                          : "Seleccionar todos"}
                      </button>
                    ) : null}
                  </div>

                  {activitiesByBlock.length === 0 ? (
                    <p className="prof__section-desc">No hay temas para este curso.</p>
                  ) : (
                    <>
                      <div className="fam__topic-chips" role="group" aria-label="Temas">
                        {activitiesByBlock.map(({ block, activities }) => {
                          if (activities.length === 0) return null;
                          const selectedCount = activities.filter((activity) =>
                            selectedActivityIds.includes(activity.id),
                          ).length;
                          return (
                            <button
                              key={block.id}
                              type="button"
                              className={`fam__topic-chip ${
                                selectedUnitId === block.id ? "fam__topic-chip--active" : ""
                              }`}
                              onClick={() => setSelectedUnitId(block.id)}
                            >
                              <span className="fam__topic-num">{block.order}</span>
                              <span className="fam__topic-name">{block.title}</span>
                              {selectedCount > 0 ? (
                                <span className="fam__topic-count">{selectedCount}</span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>

                      {!selectedUnit ? (
                        <p className="prof__section-desc fam__topic-hint">
                          Selecciona un tema para ver sus ejercicios.
                        </p>
                      ) : selectedUnit.activities.length === 0 ? (
                        <p className="prof__section-desc">Este tema no tiene ejercicios.</p>
                      ) : (
                        <div className="fam__assign-scroll fam__assign-scroll--exercises">
                          <ul className="fam__check-list">
                            {selectedUnit.activities.map((activity) => (
                              <li key={activity.id}>
                                <label className="fam__check">
                                  <input
                                    type="checkbox"
                                    checked={selectedActivityIds.includes(activity.id)}
                                    onChange={() =>
                                      setSelectedActivityIds((prev) => toggleId(prev, activity.id))
                                    }
                                  />
                                  <span>
                                    {activity.boardCard?.icon ? `${activity.boardCard.icon} ` : ""}
                                    {activity.title}
                                  </span>
                                </label>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="fam__assign-col">
                  <div className="fam__assign-col-head">
                    <h3 className="fam__assign-title">2. Emails</h3>
                    <button
                      type="button"
                      className="fam__link-btn"
                      onClick={() =>
                        setSelectedUserIds(
                          selectedUserIds.length === gradeAccounts.length
                            ? []
                            : gradeAccounts.map((row) => row.user_id),
                        )
                      }
                      disabled={gradeAccounts.length === 0}
                    >
                      {selectedUserIds.length === gradeAccounts.length && gradeAccounts.length > 0
                        ? "Quitar todos"
                        : "Seleccionar todos"}
                    </button>
                  </div>
                  {gradeAccounts.length === 0 ? (
                    <p className="prof__section-desc">
                      No hay cuentas activas de {gradeLabel(assignGrade)}.
                    </p>
                  ) : (
                    <div className="fam__assign-scroll">
                      <ul className="fam__check-list">
                        {gradeAccounts.map((row) => (
                          <li key={row.user_id}>
                            <label className="fam__check">
                              <input
                                type="checkbox"
                                checked={selectedUserIds.includes(row.user_id)}
                                onChange={() =>
                                  setSelectedUserIds((prev) => toggleId(prev, row.user_id))
                                }
                              />
                              <span className="fam__check-email">{row.email ?? "—"}</span>
                              <span className="fam__check-meta">
                                {authCountByUser.get(row.user_id) ?? 0} ej.
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              <div className="fam__assign-actions">
                <button
                  type="button"
                  className="fam__submit"
                  disabled={
                    busy ||
                    !schoolId ||
                    selectedActivityIds.length === 0 ||
                    selectedUserIds.length === 0
                  }
                  onClick={() => void onAssign()}
                >
                  {busy ? "Guardando…" : "Asignar selección"}
                </button>
                <button
                  type="button"
                  className="fam__ghost-btn"
                  disabled={
                    busy ||
                    !schoolId ||
                    selectedActivityIds.length === 0 ||
                    selectedUserIds.length === 0
                  }
                  onClick={() => void onRevoke()}
                >
                  Revocar selección
                </button>
              </div>

              {assignInfo ? (
                <p className="fam__banner fam__banner--ok" role="status">
                  {assignInfo}
                </p>
              ) : null}
              {assignError ? (
                <p className="fam__banner fam__banner--err" role="alert">
                  {assignError}
                </p>
              ) : null}
            </div>
          </section>

          <section className="prof__card fam__panel">
            <div className="prof__card-head">
              <div className="prof__card-title-row">
                <div className="prof__card-icon" aria-hidden>
                  <svg
                    className="prof__icon-lg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
                    />
                  </svg>
                </div>
                <div>
                  <h2 className="prof__section-title">Cuentas del colegio</h2>
                  <p className="prof__section-desc">Listado de accesos familias dados de alta.</p>
                </div>
              </div>
            </div>

            {accounts.length === 0 ? (
              <p className="prof__section-desc fam__empty">
                Aún no hay cuentas casa en este colegio.
              </p>
            ) : (
              <ul className="fam__rows">
                {accounts.map((row) => (
                  <li
                    key={row.membership_id}
                    className={`fam__row ${row.is_active ? "" : "fam__row--off"}`}
                  >
                    <button
                      type="button"
                      className="fam__row-main"
                      onClick={() => openDetail(row)}
                      title="Ver asignaciones"
                    >
                      <span
                        className="fam__chip"
                        style={familyChipStyle(row.avatar_color)}
                        aria-hidden
                      >
                        {row.initials ?? "—"}
                      </span>
                      <strong className="fam__email">{row.email ?? "—"}</strong>
                      <span className="fam__row-grade">{gradeLabel(row.grade_id)}</span>
                      <span
                        className={`fam__row-status ${row.is_active ? "fam__row-status--on" : "fam__row-status--off"}`}
                      >
                        {row.is_active ? "Activa" : "Inactiva"}
                      </span>
                      <span className="fam__meta">
                        {authCountByUser.get(row.user_id) ?? 0} ej. · {formatDate(row.created_at)}
                      </span>
                    </button>
                    <div className="fam__row-actions">
                      <button
                        type="button"
                        className="fam__modal-btn"
                        disabled={busy || confirmBusy}
                        onClick={() =>
                          setAccountConfirm({
                            kind: row.is_active ? "deactivate" : "activate",
                            row,
                          })
                        }
                      >
                        {row.is_active ? "Desactivar" : "Activar"}
                      </button>
                      <button
                        type="button"
                        className="fam__danger-btn"
                        disabled={busy || confirmBusy}
                        onClick={() => setAccountConfirm({ kind: "remove", row })}
                      >
                        Eliminar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>

      {detailAccount ? (
        <div
          className="prof__modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fam-detail-title"
        >
          <button
            type="button"
            className="prof__modal-backdrop"
            aria-label="Cerrar"
            onClick={() => setDetailAccount(null)}
          />
          <div className="prof__modal-card fam__detail-card">
            <h2 id="fam-detail-title" className="prof__modal-title">
              Asignaciones
            </h2>
            <p className="prof__modal-text">
              <span
                className="fam__chip"
                style={familyChipStyle(detailAccount.avatar_color)}
                aria-hidden
              >
                {detailAccount.initials ?? "—"}
              </span>{" "}
              <strong>{detailAccount.email ?? "—"}</strong>
              <br />
              {gradeLabel(detailAccount.grade_id)} · {detailAuths.length} ejercicios
            </p>

            {detailGroups.length === 0 ? (
              <p className="prof__section-desc">Todavía no tiene ejercicios asignados.</p>
            ) : (
              <div className="fam__detail-scroll">
                {detailGroups.map((group) => {
                  const groupIds = group.activities.map((item) => item.id);
                  const anyKept = groupIds.some((id) => detailKeepIds.includes(id));
                  return (
                    <div key={`${group.order}-${group.title}`} className="fam__detail-unit">
                      <div className="fam__detail-unit-head">
                        <strong>
                          {group.order < 999 ? `${group.order}. ` : ""}
                          {group.title}
                        </strong>
                        {anyKept ? (
                          <button
                            type="button"
                            className="fam__link-btn"
                            disabled={detailBusy}
                            onClick={() => void onRevokeFromDetail(groupIds)}
                          >
                            Quitar tema
                          </button>
                        ) : null}
                      </div>
                      <ul className="fam__check-list">
                        {group.activities.map((activity) => (
                          <li key={activity.id}>
                            <label className="fam__check">
                              <input
                                type="checkbox"
                                checked={detailKeepIds.includes(activity.id)}
                                disabled={detailBusy}
                                onChange={() =>
                                  setDetailKeepIds((prev) => toggleId(prev, activity.id))
                                }
                              />
                              <span>
                                {activity.icon ? `${activity.icon} ` : ""}
                                {activity.title}
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="prof__modal-actions fam__detail-actions">
              {detailDirty ? (
                <button
                  type="button"
                  className="fam__submit"
                  disabled={detailBusy || confirmBusy}
                  onClick={() => void onSaveDetailChecks()}
                >
                  {detailBusy ? "Guardando…" : "Guardar cambios"}
                </button>
              ) : null}
              <button
                type="button"
                className="fam__ghost-btn"
                disabled={detailBusy || confirmBusy}
                onClick={() =>
                  setAccountConfirm({
                    kind: detailAccount.is_active ? "deactivate" : "activate",
                    row: detailAccount,
                  })
                }
              >
                {detailAccount.is_active ? "Desactivar" : "Activar"}
              </button>
              <button
                type="button"
                className="fam__danger-btn"
                disabled={detailBusy || confirmBusy}
                onClick={() => setAccountConfirm({ kind: "remove", row: detailAccount })}
              >
                Eliminar
              </button>
              <button
                type="button"
                className="fam__ghost-btn"
                onClick={() => setDetailAccount(null)}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {accountConfirm ? (
        <div
          className="prof__modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fam-confirm-title"
        >
          <button
            type="button"
            className="prof__modal-backdrop"
            aria-label="Cerrar"
            disabled={confirmBusy}
            onClick={() => {
              if (!confirmBusy) setAccountConfirm(null);
            }}
          />
          <div className="prof__modal-card fam__confirm-card">
            <h2 id="fam-confirm-title" className="prof__modal-title">
              {accountConfirm.kind === "remove"
                ? "Eliminar cuenta casa"
                : accountConfirm.kind === "deactivate"
                  ? "Desactivar acceso"
                  : "Activar acceso"}
            </h2>
            <p className="prof__modal-text">
              {accountConfirm.kind === "remove" ? (
                <>
                  ¿Eliminar <strong>{accountConfirm.row.email ?? "—"}</strong>? No podrá entrar, se
                  borran sus asignaciones y el email queda libre para un alta nueva.
                </>
              ) : accountConfirm.kind === "deactivate" ? (
                <>
                  ¿Desactivar <strong>{accountConfirm.row.email ?? "—"}</strong>? No podrá entrar
                  hasta que la actives de nuevo. Las asignaciones se conservan.
                </>
              ) : (
                <>
                  ¿Activar <strong>{accountConfirm.row.email ?? "—"}</strong>? Recuperará el acceso
                  casa con su email y contraseña.
                </>
              )}
            </p>
            <div className="prof__modal-actions fam__confirm-actions">
              <button
                type="button"
                className="fam__modal-btn"
                disabled={confirmBusy}
                onClick={() => setAccountConfirm(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="fam__modal-btn"
                disabled={confirmBusy}
                onClick={() => void runAccountConfirm()}
              >
                {confirmBusy
                  ? "Espera…"
                  : accountConfirm.kind === "remove"
                    ? "Eliminar"
                    : accountConfirm.kind === "deactivate"
                      ? "Desactivar"
                      : "Activar"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
