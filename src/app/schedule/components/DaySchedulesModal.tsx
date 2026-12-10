'use client';

import React from 'react';
import { X, Calendar, ChevronRight, Plus } from 'lucide-react';
import { CustomSchedule } from '../types';
import { getScheduleColor, getScheduleKind, getScheduleKindLabel, formatKoreanDateWithWeekday, KIND_THEME_COLORS } from '../utils';
import ScheduleTypeIcon from './ScheduleTypeIcon';

interface DaySchedulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  dateStr: string;
  schedules: CustomSchedule[];
  onSelectSchedule: (schedule: CustomSchedule) => void;
  onOpenAddModal?: (dateStr: string) => void;
}

export default function DaySchedulesModal({
  isOpen,
  onClose,
  dateStr,
  schedules,
  onSelectSchedule,
  onOpenAddModal,
}: DaySchedulesModalProps) {
  if (!isOpen || !dateStr) return null;

  const formattedDate = formatKoreanDateWithWeekday(dateStr);

  const bookmarkList = schedules.filter((s) => getScheduleKind(s) === 'bookmark');
  const academicList = schedules.filter((s) => getScheduleKind(s) === 'academic');
  const personalList = schedules.filter((s) => getScheduleKind(s) === 'personal');
  const jobList = schedules.filter((s) => getScheduleKind(s) === 'job');

  const sections = [
    { kind: 'bookmark' as const, label: '북마크 일정', list: bookmarkList, color: KIND_THEME_COLORS.bookmark },
    { kind: 'academic' as const, label: '학사일정', list: academicList, color: KIND_THEME_COLORS.academic },
    { kind: 'personal' as const, label: '개인일정', list: personalList, color: KIND_THEME_COLORS.personal },
    { kind: 'job' as const, label: '취업 공지 마감', list: jobList, color: KIND_THEME_COLORS.job },
  ].filter((sec) => sec.list.length > 0);

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-white w-full max-w-[380px] rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95">
        {/* 상단 헤더 */}
        <div className="flex items-center justify-between border-b border-slate-100 p-4 pb-3">
          <div>
            <div className="flex items-center gap-1.5 text-dongseo-700 font-extrabold text-xs">
              <Calendar className="w-3.5 h-3.5" />
              <span>전체 일정 ({schedules.length}개)</span>
            </div>
            <h3 className="text-base font-extrabold text-slate-900 tracking-tight mt-0.5">
              {formattedDate}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition"
            aria-label="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 일정 리스트 (북마크, 학사, 개인 일정 카테고리별 분류) */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {sections.map((sec) => (
            <div key={sec.kind} className="space-y-2">
              {/* 카테고리 분류 헤더 및 개수 표시 */}
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-1.5">
                  <ScheduleTypeIcon kind={sec.kind} bgColor={sec.color} size="sm" />
                  <span className="text-xs font-black text-slate-800">{sec.label}</span>
                  <span
                    className="text-[10px] font-extrabold px-1.5 py-0.2 rounded-full text-white leading-none shadow-2xs"
                    style={{ backgroundColor: sec.color }}
                  >
                    {sec.list.length}개
                  </span>
                </div>
              </div>

              {/* 해당 카테고리 일정 카드 목록 */}
              <div className="space-y-1.5">
                {sec.list.map((s, idx) => {
                  const badgeColor = getScheduleColor(s);
                  const fixedEndDate = s.endDate && s.endDate >= s.startDate ? s.endDate : s.startDate;
                  const isMultiDay = s.startDate !== fixedEndDate;
                  const isStartDay = dateStr === s.startDate;
                  const isEndDay = dateStr === fixedEndDate;
                  const titleSuffix = isMultiDay
                    ? isStartDay
                      ? ' (시작)'
                      : isEndDay
                      ? ' (종료)'
                      : ''
                    : '';
                  const displayTitle = s.title.includes('시작') || s.title.includes('종료')
                    ? s.title
                    : `${s.title}${titleSuffix}`;
                  const isBookmarkNotice = s.id.startsWith('personal-bookmark-');

                  return (
                    <div
                      key={s.id || idx}
                      onClick={() => {
                        onClose();
                        onSelectSchedule(s);
                      }}
                      className="cursor-pointer group p-2.5 rounded-2xl bg-slate-50/90 hover:bg-slate-100 border border-slate-100 transition flex items-center justify-between gap-2.5 active:scale-98"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div
                          className="w-1.5 self-stretch rounded-full shrink-0"
                          style={{ backgroundColor: badgeColor }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 mb-0.5">
                            {isBookmarkNotice && (
                              <span className="text-[10px] text-amber-700 font-bold bg-amber-50 px-1 py-0.2 rounded">
                                공지
                              </span>
                            )}
                            <span className="text-[11px] text-slate-500 font-medium truncate">
                              {s.isAllDay || (!s.startTime && !s.endTime)
                                ? '하루 종일'
                                : `${s.startTime || '00:00'} ~ ${s.endTime || '00:00'}`}
                            </span>
                          </div>
                          <h4 className="text-xs font-bold text-slate-900 group-hover:text-dongseo-700 transition leading-snug break-keep">
                            {displayTitle}
                          </h4>
                          {isMultiDay && (
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              기간: {s.startDate} ~ {fixedEndDate}
                            </p>
                          )}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-600 transition shrink-0" />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* 하단 버튼 */}
        <div className="p-3 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between gap-2">
          {onOpenAddModal && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAddModal(dateStr);
              }}
              className="flex-1 py-2 px-3 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold rounded-xl transition flex items-center justify-center gap-1.5 shadow-2xs active:scale-98"
            >
              <Plus className="w-3.5 h-3.5 text-dongseo-700" />
              <span>새 일정 추가</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-4 bg-dongseo-700 hover:bg-dongseo-800 text-white text-xs font-bold rounded-xl transition shadow-2xs active:scale-98"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
