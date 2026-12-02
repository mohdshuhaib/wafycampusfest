"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase"
import { EventScorer } from "@/components/scoring/event-scorer"
import { PublishManager } from "@/components/scoring/publish-manager"
import { TabulationManager } from "@/components/scoring/tabulation-manager"
import { ResultAnalyseManager } from "@/components/scoring/result-analyse-manager"
import { GradeSettingsDialog } from "@/components/scoring/grade-settings-dialog"
import { PenaltySettingsDialog } from "@/components/scoring/penalty-settings-dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Settings, BarChart3, Download, ChevronDown, Loader2, FileSpreadsheet, Trophy, Sparkles, Medal, SlidersHorizontal, Globe, Calculator, TrendingUp, MinusCircle, Lock, Unlock, UserCheck } from "lucide-react"
import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"

const SECTIONS = [
  { id: 'ON_STAGE', label: 'On Stage', section: 'Senior', cat: 'ON STAGE' },
  { id: 'OFF_STAGE', label: 'Off Stage', section: 'Senior', cat: 'OFF STAGE' },
  { id: 'GENERAL', label: 'General', section: 'Senior', cat: 'GENERAL' },
  { id: 'SPECIAL', label: 'Special', section: 'Senior', cat: 'SPECIAL' },
]

const EXPORT_CATEGORIES = [
  { label: 'All Students', value: 'Senior' },
]

const PERFORMANCE_CATEGORIES = [
  { label: 'All Students', value: 'Senior' },
]

export default function ScoringPage() {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState(SECTIONS[0].id)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [isPenaltyOpen, setIsPenaltyOpen] = useState(false)
  const [isResultsLocked, setIsResultsLocked] = useState(false)
  const [togglingLock, setTogglingLock] = useState(false)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [downloadingExcel, setDownloadingExcel] = useState(false)
  const supabase = createClient()

  const loadLockStatus = async () => {
    try {
      const res = await fetch("/api/admin/results-lock")
      if (res.ok) {
        const data = await res.json()
        setIsResultsLocked(Boolean(data.locked))
      }
    } catch (e) {
      console.error(e)
    }
  }

  useEffect(() => {
    loadLockStatus()
  }, [])

  const handleToggleResultsLock = async () => {
    try {
      setTogglingLock(true)
      const next = !isResultsLocked
      const res = await fetch("/api/admin/results-lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locked: next }),
      })
      if (res.ok) {
        setIsResultsLocked(next)
        handleScoreUpdate()
      }
    } catch (e) {
      console.error(e)
    } finally {
      setTogglingLock(false)
    }
  }

  // Load XLSX Script for Excel Generation
  useEffect(() => {
    const loadScript = (src: string) => {
        if (document.querySelector(`script[src="${src}"]`)) return;
        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        document.body.appendChild(script);
    };
    loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
  }, []);

  const handleScoreUpdate = () => {
    // Optional: Refresh logic if needed
  }

  // --- GENERATE RESULTS PDF ---
  const generateResultsPDF = async (sectionLabel: string, sectionValue: string) => {
      setDownloadingPdf(true)
      try {
          // 1. Fetch Events for Section
          const { data: events, error: eventsError } = await supabase
              .from('events')
              .select('id, name, event_code, grade_type, category')
              .contains('applicable_section', [sectionValue])
              .order('name');

          if (eventsError) throw eventsError;
          if (!events || events.length === 0) {
              alert(`No events found for ${sectionLabel} section.`);
              setDownloadingPdf(false);
              return;
          }

          // 2. Fetch Results (First, Second, Third)
          const typedEvents = events as Array<{ id: string; name: string; event_code: string; grade_type: string; category: string }>;
          const eventIds = typedEvents.map((e) => e.id);
          const { data: results, error: resultsError } = await supabase
              .from('participations')
              .select(`
                  event_id,
                  result_position,
                  student:students ( name, chest_no ),
                  team:teams ( name )
              `)
              .in('event_id', eventIds)
              .not('result_position', 'is', null);

          if (resultsError) throw resultsError;

          // 3. Generate PDF
          const doc = new jsPDF();

          // Title
          doc.setFontSize(18);
          doc.setFont("helvetica", "bold");
          doc.text(`SENIOR SECTION - FINAL RESULTS`, 105, 20, { align: "center" });
          doc.setFontSize(12);
          doc.setFont("helvetica", "normal");
          doc.text("WAFY CAMPUS ARTS FEST 2026-27", 105, 28, { align: "center" });

          const tableBody: any[] = [];

          typedEvents.forEach((event) => {
              const eventResults = (results as Array<{ event_id: string; result_position: string; student: { name: string; chest_no: string }; team: { name: string } }>)?.filter(r => r.event_id === event.id) || [];
              const isTeamEvent = event.grade_type === 'D' || event.grade_type === 'C' || event.category === 'SPECIAL' || event.category === 'GENERAL';

              const getWinners = (pos: string) => {
                  // Filter for ALL winners in this position (handles ties)
                  const winners = eventResults.filter(r => r.result_position === pos);

                  if (winners.length === 0) return "-";

                  // Map each winner to a string and join them with newlines
                  return winners.map(w => {
                      if (isTeamEvent) {
                          // Show Team Name for Category C
                          return w.team?.name || "Unknown Team";
                      } else {
                          // Show Participant Name, Chest No AND Team Name for others
                          return `${w.student?.name || "Unknown"} (${w.student?.chest_no || "N/A"}) - ${w.team?.name || ""}`;
                      }
                  }).join("\n");
              };

              tableBody.push([
                  event.name, // Event Name
                  getWinners('FIRST'),
                  getWinners('SECOND'),
                  getWinners('THIRD')
              ]);
          });

          autoTable(doc, {
              startY: 35,
              head: [["Event Name", "First", "Second", "Third"]],
              body: tableBody,
              theme: 'grid',
              headStyles: {
                  fillColor: [40, 40, 40],
                  halign: 'center',
                  valign: 'middle'
              },
              bodyStyles: {
                  valign: 'middle'
              },
              styles: { fontSize: 10, cellPadding: 3 },
              columnStyles: {
                  0: { fontStyle: 'bold', cellWidth: 50 }, // Event Name column width
                  1: { cellWidth: 'auto' },
                  2: { cellWidth: 'auto' },
                  3: { cellWidth: 'auto' }
              }
          });

          doc.save(`Senior_Results.pdf`);

      } catch (err) {
          console.error("PDF Generation Error:", err);
          alert("Failed to generate PDF. Please try again.");
      } finally {
          setDownloadingPdf(false);
      }
  }

  // --- GENERATE PERFORMANCE REPORT (FIRST PRIZES ONLY) ---
  const generatePerformanceReport = async (category: string) => {
      setDownloadingPdf(true)
      try {
          // 1. Fetch only FIRST positions for students in this section
          const { data: participations, error } = await supabase
              .from('participations')
              .select(`
                  result_position,
                  performance_grade,
                  events ( name ),
                  students!inner ( name, chest_no, section )
              `)
              .eq('students.section', category)
              .eq('result_position', 'FIRST'); // Strict Filter: Only First

          if (error) throw error;
          if (!participations || participations.length === 0) {
              alert(`No First Prize winners found for ${category}.`);
              setDownloadingPdf(false);
              return;
          }

          // 2. Group by Student
          const studentMap: Record<string, any[]> = {};
          participations.forEach((p: any) => {
              const key = `${p.students.name} (${p.students.chest_no})`;
              if (!studentMap[key]) studentMap[key] = [];
              studentMap[key].push(p);
          });

          // 3. Generate PDF
          const doc = new jsPDF();
          doc.setFontSize(18);
          doc.setFont("helvetica", "bold");
          doc.text(`${category.toUpperCase()} - FIRST PRIZE WINNERS`, 105, 20, { align: "center" });
          doc.setFontSize(10);
          doc.setFont("helvetica", "normal");
          doc.text("WAFY CAMPUS ARTS FEST 2026-27", 105, 28, { align: "center" });

          const tableRows: any[] = [];

          // Sort students alphabetically
          Object.keys(studentMap).sort().forEach((studentKey) => {
              const results = studentMap[studentKey];

              // Sort events alphabetically if needed, or by grade
              results.forEach((r, index) => {
                  tableRows.push([
                      index === 0 ? studentKey : "", // Only show name on first row of the student's block
                      r.events?.name || "Unknown Event",
                      r.result_position,
                      r.performance_grade || "-"
                  ]);
              });
          });

          autoTable(doc, {
              startY: 35,
              head: [["Participant", "Event", "Position", "Grade"]],
              body: tableRows,
              theme: 'grid',
              headStyles: { fillColor: [70, 70, 70] }, // Dark header
              columnStyles: {
                  0: { fontStyle: 'bold', cellWidth: 70 }, // Name column
                  1: { cellWidth: 'auto' },
                  2: { cellWidth: 30 },
                  3: { cellWidth: 20, halign: 'center' }
              }
          });

          doc.save(`${category}_First_Prizes_Report.pdf`);

      } catch (err) {
          console.error("Report Generation Error:", err);
          alert("Failed to generate report.");
      } finally {
          setDownloadingPdf(false);
      }
  }

  // --- GENERATE ALL INDIVIDUAL RESULTS PDF (INCLUDES GROUP ITEMS FOR EACH PARTICIPANT) ---
  const generateAllIndividualResultsPDF = async (firstOnly = false) => {
      setDownloadingPdf(true);
      try {
          // 1. Fetch all events
          const { data: eventsData, error: eventsErr } = await supabase
              .from('events')
              .select('id, name, event_code, grade_type, category');

          if (eventsErr) throw eventsErr;

          const eventMap = new Map<string, { id: string; name: string; event_code: string; grade_type: string; category: string; isTeamEvent: boolean }>();
          (eventsData || []).forEach((ev: any) => {
              const isTeamEvent = ev.grade_type === 'D' || ev.grade_type === 'C' || ev.category === 'SPECIAL' || ev.category === 'GENERAL';
              eventMap.set(ev.id, { ...ev, isTeamEvent });
          });

          // 2. Fetch all participations (paginated/high range to ensure nothing is missed)
          const { data: partsData, error: partsErr } = await supabase
              .from('participations')
              .select(`
                  id,
                  event_id,
                  team_id,
                  student_id,
                  result_position,
                  performance_grade,
                  group_label,
                  student:students ( id, name, chest_no, class_grade ),
                  team:teams ( id, name )
              `)
              .range(0, 4999);

          if (partsErr) throw partsErr;

          const allParts = (partsData || []) as any[];

          // 3. Build team winning results lookup for group/team events
          // Key: `${event_id}__${team_id}` -> array of winning team entries
          const posRank: Record<string, number> = firstOnly
              ? { FIRST: 1 }
              : { FIRST: 1, SECOND: 2, THIRD: 3 };
          const teamWinsMap = new Map<string, Array<{ result_position: string; performance_grade: string | null; group_label: string | null }>>();

          allParts.forEach((p) => {
              const ev = eventMap.get(p.event_id);
              if (!ev || !ev.isTeamEvent) return;
              if (p.student_id !== null) return; // Team score rows have student_id = null
              if (!p.result_position || !posRank[p.result_position]) return;

              const key = `${p.event_id}__${p.team_id}`;
              if (!teamWinsMap.has(key)) teamWinsMap.set(key, []);
              teamWinsMap.get(key)!.push({
                  result_position: p.result_position,
                  performance_grade: p.performance_grade || null,
                  group_label: p.group_label || null,
              });
          });

          // 4. Aggregate prizes per individual student
          interface PrizeItem {
              eventId: string;
              eventName: string;
              position: string;
              grade: string | null;
          }
          interface StudentResultEntry {
              id: string;
              name: string;
              classGrade: string;
              teamName: string;
              prizes: PrizeItem[];
              seenEvents: Set<string>;
          }

          const studentResultsMap = new Map<string, StudentResultEntry>();

          allParts.forEach((p) => {
              if (!p.student_id || !p.student) return;
              const ev = eventMap.get(p.event_id);
              if (!ev) return;

              let matchedPosition: string | null = null;
              let matchedGrade: string | null = null;

              if (!ev.isTeamEvent) {
                  // Individual item
                  if (p.result_position && posRank[p.result_position]) {
                      matchedPosition = p.result_position;
                      matchedGrade = p.performance_grade || null;
                  }
              } else {
                  // Group / Team item: check if this participant's team won a prize in this event
                  const key = `${p.event_id}__${p.team_id}`;
                  const teamWins = teamWinsMap.get(key);
                  if (teamWins && teamWins.length > 0) {
                      let chosen = p.group_label
                          ? teamWins.find((w) => w.group_label === p.group_label)
                          : undefined;
                      if (!chosen) {
                          // Pick highest position if multiple groups from same team won
                          const sorted = [...teamWins].sort(
                              (a, b) => (posRank[a.result_position] || 9) - (posRank[b.result_position] || 9)
                          );
                          chosen = sorted[0];
                      }
                      if (chosen) {
                          matchedPosition = chosen.result_position;
                          matchedGrade = chosen.performance_grade;
                      }
                  }
              }

              if (!matchedPosition) return;

              const sid = p.student.id;
              if (!studentResultsMap.has(sid)) {
                  studentResultsMap.set(sid, {
                      id: sid,
                      name: p.student.name || "Unknown",
                      classGrade: p.student.class_grade || "-",
                      teamName: p.team?.name || "-",
                      prizes: [],
                      seenEvents: new Set<string>(),
                  });
              }

              const entry = studentResultsMap.get(sid)!;
              if (!entry.seenEvents.has(ev.id)) {
                  entry.seenEvents.add(ev.id);
                  entry.prizes.push({
                      eventId: ev.id,
                      eventName: ev.name,
                      position: matchedPosition,
                      grade: matchedGrade,
                  });
              }
          });

          const winnersList = Array.from(studentResultsMap.values())
              .filter((s) => s.prizes.length > 0)
              .sort((a, b) => a.name.localeCompare(b.name));

          if (winnersList.length === 0) {
              alert("No individual prize results found yet.");
              setDownloadingPdf(false);
              return;
          }

          const formatPosition = (pos: string) => {
              if (pos === "FIRST") return "1st";
              if (pos === "SECOND") return "2nd";
              if (pos === "THIRD") return "3rd";
              return pos;
          };

          // Sort each student's prizes by position (1st, 2nd, 3rd) then event name
          winnersList.forEach((s) => {
              s.prizes.sort((a, b) => {
                  const rA = posRank[a.position] || 9;
                  const rB = posRank[b.position] || 9;
                  if (rA !== rB) return rA - rB;
                  return a.eventName.localeCompare(b.eventName);
              });
          });

          // 5. Generate PDF
          const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
          const pageWidth = doc.internal.pageSize.getWidth();

          doc.setFontSize(17);
          doc.setFont("helvetica", "bold");
          doc.setTextColor(10, 29, 44);
          doc.text(
              firstOnly ? "Wafy Campus All Individual First Winners" : "Wafy Campus All Individual Results",
              pageWidth / 2,
              18,
              { align: "center" }
          );

          doc.setFontSize(10);
          doc.setFont("helvetica", "normal");
          doc.setTextColor(90, 109, 126);
          doc.text(
              `WAFY CAMPUS ARTS FEST 2026-27  •  ${firstOnly ? "First Prize Winners" : "Total Winners"}: ${winnersList.length}`,
              pageWidth / 2,
              25,
              { align: "center" }
          );

          doc.setDrawColor(212, 175, 55);
          doc.setLineWidth(0.5);
          doc.line(14, 29, pageWidth - 14, 29);

          const tableBody = winnersList.map((student, idx) => {
              const participantText = `${student.name}\nClass: ${student.classGrade}  |  Team: ${student.teamName}`;
              const prizesText = student.prizes
                  .map((pr, pIdx) => {
                      const posStr = formatPosition(pr.position);
                      const gradeStr = pr.grade && pr.grade !== "NONE" ? ` with ${pr.grade} Grade` : "";
                      return `${pIdx + 1}) ${pr.eventName} ${posStr}${gradeStr}`;
                  })
                  .join("\n");

              return [
                  String(idx + 1),
                  participantText,
                  prizesText,
              ];
          });

          autoTable(doc, {
              startY: 34,
              margin: { left: 14, right: 14, bottom: 16 },
              head: [["Sl No", "Participant", "Prizes"]],
              body: tableBody,
              theme: "grid",
              headStyles: {
                  fillColor: [10, 29, 44],
                  textColor: [246, 242, 232],
                  fontStyle: "bold",
                  fontSize: 10,
                  halign: "left",
                  valign: "middle",
              },
              styles: {
                  fontSize: 9.5,
                  cellPadding: 3.5,
                  valign: "top",
                  textColor: [20, 30, 45],
                  lineColor: [215, 222, 230],
                  lineWidth: 0.25,
              },
              alternateRowStyles: {
                  fillColor: [248, 250, 252],
              },
              columnStyles: {
                  0: { cellWidth: 16, halign: "center", fontStyle: "bold" },
                  1: { cellWidth: 68, fontStyle: "bold" },
                  2: { cellWidth: "auto" },
              },
              didDrawPage: () => {
                  const pageCount = (doc as any).internal.getNumberOfPages();
                  const currentPage = (doc as any).internal.getCurrentPageInfo().pageNumber;
                  doc.setFontSize(8);
                  doc.setTextColor(120, 130, 145);
                  doc.text(
                      `Page ${currentPage} of ${pageCount}`,
                      pageWidth / 2,
                      doc.internal.pageSize.getHeight() - 8,
                      { align: "center" }
                  );
              },
          });

          doc.save(
              firstOnly
                  ? "Wafy_Campus_All_Individual_First_Winners.pdf"
                  : "Wafy_Campus_All_Individual_Results.pdf"
          );

      } catch (err) {
          console.error("Individual Results PDF Error:", err);
          alert("Failed to generate individual results PDF.");
      } finally {
          setDownloadingPdf(false);
      }
  }

  // --- GENERATE RESULTS EXCEL ---
  const generateResultsExcel = async () => {
      // @ts-ignore
      if (!window.XLSX) { alert("Excel library loading... Please try again."); return; }

      setDownloadingExcel(true);
      try {
          // @ts-ignore
          const wb = window.XLSX.utils.book_new();

          type EventType = { id: string; name: string; grade_type: string; category: string };
          type ResultType = {
            event_id: string;
            result_position: string;
            performance_grade: string;
            student: { name: string; chest_no: string } | null;
            team: { name: string } | null;
          };

          for (const category of EXPORT_CATEGORIES) {
              // 1. Fetch Events
              const { data: events } = await supabase
                  .from('events')
                  .select('id, name, grade_type, category')
                  .contains('applicable_section', [category.value])
                  .order('name');

              if (!events || events.length === 0) continue;

              const typedEvents = events as EventType[];
              const eventIds = typedEvents.map(e => e.id);

              // 2. Fetch Results
              const { data: results } = await supabase
                  .from('participations')
                  .select(`
                      event_id,
                      result_position,
                      performance_grade,
                      student:students ( name, chest_no ),
                      team:teams ( name )
                  `)
                  .in('event_id', eventIds)
                  .not('result_position', 'is', null)
                  .order('event_id');

              const typedResults = (results || []) as ResultType[];

              // 3. Format Data Rows
              const sheetRows: any[] = [];

              // Header Row
              sheetRows.push(["Event Name", "Participant", "Position", "Grade"]);

              typedEvents.forEach(event => {
                  const eventResults = typedResults.filter(r => r.event_id === event.id) || [];
                  const isTeamEvent = event.grade_type === 'D' || event.grade_type === 'C' || event.category === 'SPECIAL' || event.category === 'GENERAL';

                  // Sort results by position rank
                  const positionRank: Record<string, number> = { 'FIRST': 1, 'SECOND': 2, 'THIRD': 3 };
                  eventResults.sort((a, b) => (positionRank[a.result_position] || 9) - (positionRank[b.result_position] || 9));

                  eventResults.forEach(r => {
                      let participantName = "";
                      if (isTeamEvent) {
                          participantName = r.team?.name || "Unknown Team";
                      } else {
                          participantName = `${r.student?.name || "Unknown"} (${r.student?.chest_no || "N/A"})`;
                      }

                      sheetRows.push([
                          event.name,
                          participantName,
                          r.result_position || "-",
                          r.performance_grade || "-"
                      ]);
                  });

                  // Add empty row between events for readability
                  if(eventResults.length > 0) sheetRows.push(["", "", "", ""]);
              });

              if (sheetRows.length > 1) { // Only add if we have data
                  // @ts-ignore
                  const ws = window.XLSX.utils.aoa_to_sheet(sheetRows);
                  // @ts-ignore
                  window.XLSX.utils.book_append_sheet(wb, ws, category.label);
              }
          }

          // @ts-ignore
          window.XLSX.writeFile(wb, `ArtsFest_Full_Results_${new Date().toISOString().slice(0, 10)}.xlsx`);

      } catch (err) {
          console.error("Excel Generation Error:", err);
          alert("Failed to generate Excel file.");
      } finally {
          setDownloadingExcel(false);
      }
  }

  return (
    <div className="flex min-h-screen flex-col gap-6 pb-20 font-sans">
      <section className="surface-dark relative shrink-0 overflow-hidden rounded-[2rem] p-5 sm:p-6 shadow-sm">

        <div className="relative grid gap-5 xl:grid-cols-[1fr_auto] xl:items-end">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-gold/25 bg-gold/10 px-3 py-2 text-xs font-bold uppercase tracking-[0.12em] text-gold">
              <Sparkles className="size-3.5" />
              Scoring Studio
            </div>
            <h1 className="text-display mt-4 text-3xl text-ivory sm:text-4xl">Register winners with confidence.</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-ivory/62">
              Choose an event, rank winners, apply performance grades, publish marked results live, and export official reports.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 xl:justify-end">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" disabled={downloadingPdf} className="border-gold/25 bg-gold/10 text-gold hover:bg-gold/15">
                  <Medal className="size-4" />
                  <span className="hidden sm:inline">First Winners</span>
                  <ChevronDown className="size-4 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="surface-elevated z-50 w-56 rounded-2xl border-navy/10 p-2">
                {PERFORMANCE_CATEGORIES.map((cat) => (
                  <DropdownMenuItem key={cat.value} onClick={() => generatePerformanceReport(cat.value)} className="cursor-pointer rounded-xl px-3 py-2 font-semibold text-navy focus:bg-navy/7">
                    {cat.label}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuItem onClick={() => generateAllIndividualResultsPDF(true)} className="cursor-pointer rounded-xl px-3 py-2 font-semibold text-navy focus:bg-navy/7">
                  All Students Individual
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              variant="outline"
              disabled={downloadingPdf}
              onClick={() => generateAllIndividualResultsPDF(false)}
              className="border-cyan-400/30 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20 hover:text-white"
            >
              {downloadingPdf ? <Loader2 className="size-4 animate-spin" /> : <UserCheck className="size-4" />}
              <span className="hidden sm:inline">Individual Results</span>
            </Button>

            <Button variant="outline" disabled={downloadingExcel} onClick={generateResultsExcel}>
              {downloadingExcel ? <Loader2 className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />}
              <span className="hidden sm:inline">Excel</span>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" disabled={downloadingPdf}>
                  {downloadingPdf ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                  <span className="hidden sm:inline">PDF</span>
                  <ChevronDown className="size-4 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="surface-elevated z-50 w-52 rounded-2xl border-navy/10 p-2">
                {EXPORT_CATEGORIES.map((cat) => (
                  <DropdownMenuItem key={cat.value} onClick={() => generateResultsPDF(cat.label, cat.value)} className="cursor-pointer rounded-xl px-3 py-2 font-semibold text-navy focus:bg-navy/7">
                    {cat.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              variant="outline"
              onClick={handleToggleResultsLock}
              disabled={togglingLock}
              className={
                isResultsLocked
                  ? "border-rose-400 bg-rose-600 text-white hover:bg-rose-700 font-bold animate-pulse"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 hover:text-white"
              }
              title={isResultsLocked ? "Public results are locked. Click to unlock." : "Public results are live. Click to lock in curiosity mode."}
            >
              {togglingLock ? (
                <Loader2 className="size-4 animate-spin" />
              ) : isResultsLocked ? (
                <Lock className="size-4" />
              ) : (
                <Unlock className="size-4" />
              )}
              <span>{isResultsLocked ? "Results Locked" : "Lock Results"}</span>
            </Button>

            <Button
              variant="outline"
              onClick={() => setIsPenaltyOpen(true)}
              className="border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 hover:text-white"
            >
              <MinusCircle className="size-4" />
              <span>Minus Marks</span>
            </Button>
            <Button variant="outline" onClick={() => setIsSettingsOpen(true)}>
              <Settings className="size-4" />
              <span className="hidden sm:inline">Rules</span>
            </Button>
            <Button onClick={() => router.push('/admin/leaderboard')}>
              <BarChart3 className="size-4" />
              Leaderboard
            </Button>
          </div>
        </div>
      </section>

      <div className="surface-elevated flex flex-col rounded-[2rem] border border-navy/10 shadow-xs">
           <Tabs value={activeTab} onValueChange={setActiveTab} className="flex flex-col">

             <div className="shrink-0 border-b border-navy/10 bg-ivory/60 px-3 pt-3 rounded-t-[2rem]">
                <div className="overflow-x-auto pb-2 scrollbar-none">
                    <TabsList className="h-auto w-max justify-start gap-2 rounded-2xl bg-navy/6 p-1">
                        {SECTIONS.map(sec => (
                            <TabsTrigger
                                key={sec.id}
                                value={sec.id}
                                className="rounded-xl px-4 py-2 text-xs font-bold text-slatebrand transition-all duration-200 hover:bg-gold/12 hover:text-navy data-[state=active]:bg-gold data-[state=active]:text-navy data-[state=active]:shadow-gold md:text-sm cursor-pointer"
                            >
                                <SlidersHorizontal className="mr-2 hidden size-3.5 sm:inline" />
                                {sec.label}
                            </TabsTrigger>
                        ))}

                        {/* Tabulation Tab */}
                        <TabsTrigger
                            value="TABULATION"
                            className="rounded-xl px-4 py-2 text-xs font-bold text-slatebrand transition-all duration-200 hover:bg-gold/15 hover:text-navy data-[state=active]:bg-navy data-[state=active]:text-ivory data-[state=active]:shadow-premium md:text-sm cursor-pointer flex items-center gap-1.5"
                        >
                            <Calculator className="size-3.5 text-gold" />
                            <span>Tabulation</span>
                        </TabsTrigger>

                        {/* New Publish Results Tab */}
                        <TabsTrigger
                            value="PUBLISH"
                            className="rounded-xl px-4 py-2 text-xs font-bold text-slatebrand transition-all duration-200 hover:bg-emerald-500/15 hover:text-emerald-800 data-[state=active]:bg-navy data-[state=active]:text-ivory data-[state=active]:shadow-premium md:text-sm cursor-pointer flex items-center gap-1.5"
                        >
                            <Globe className="size-3.5 text-gold" />
                            <span>Publish Results</span>
                        </TabsTrigger>

                        {/* Result Analyse Tab */}
                        <TabsTrigger
                            value="ANALYSE"
                            className="rounded-xl px-4 py-2 text-xs font-bold text-slatebrand transition-all duration-200 hover:bg-gold/15 hover:text-navy data-[state=active]:bg-navy data-[state=active]:text-ivory data-[state=active]:shadow-premium md:text-sm cursor-pointer flex items-center gap-1.5"
                        >
                            <TrendingUp className="size-3.5 text-gold" />
                            <span>Result Analyse</span>
                        </TabsTrigger>
                    </TabsList>
                </div>
             </div>

             <div className="relative bg-mist/45 p-3 md:p-6 rounded-b-[2rem]">
                {SECTIONS.map(sec => (
                    <TabsContent key={sec.id} value={sec.id} className="mt-0 data-[state=inactive]:hidden">
                        <EventScorer
                            section={sec.section}
                            category={sec.cat}
                            onScoreSaved={handleScoreUpdate}
                        />
                    </TabsContent>
                ))}

                {/* Tabulation Tab Content */}
                <TabsContent value="TABULATION" className="mt-0 data-[state=inactive]:hidden">
                    <TabulationManager onScoreSaved={handleScoreUpdate} />
                </TabsContent>

                {/* Publish Tab Content */}
                <TabsContent value="PUBLISH" className="mt-0 data-[state=inactive]:hidden">
                    <PublishManager onPublishChanged={handleScoreUpdate} />
                </TabsContent>

                {/* Result Analyse Tab Content */}
                <TabsContent value="ANALYSE" className="mt-0 data-[state=inactive]:hidden">
                    <ResultAnalyseManager onPublishChanged={handleScoreUpdate} />
                </TabsContent>
             </div>
           </Tabs>
      </div>

      <GradeSettingsDialog
        open={isSettingsOpen}
        onOpenChange={setIsSettingsOpen}
        onSuccess={handleScoreUpdate}
      />

      <PenaltySettingsDialog
        open={isPenaltyOpen}
        onOpenChange={setIsPenaltyOpen}
        onSuccess={handleScoreUpdate}
      />
    </div>
  )
}
