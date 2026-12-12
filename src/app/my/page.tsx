'use client';

import React, { useEffect, useState } from 'react';
import Header from '@/components/Header';
import MenuList from '@/components/my/MenuList';
import ProfileCard from '@/components/my/ProfileCard';
import ThemeSelect from '@/components/my/ThemeSelect';
import { getBookmarkedIds } from '@/lib/bookmarks';
import { getKeywordAlerts } from '@/lib/keyword-alerts';
import { getAlertSettings } from '@/lib/alert-settings';
import { Bookmark, BellRing, MessageSquareText, Info, FileText, ShieldCheck, Star, LayoutDashboard } from 'lucide-react';
import { useCurrentUser } from '@/lib/use-current-user';
import { getCurrentAuthHeaders } from '@/lib/current-user';

export default function MyPage() {
  const [bookmarkCount, setBookmarkCount] = useState(0);
  const [alertSummary, setAlertSummary] = useState('');
  const { user } = useCurrentUser();
  const [isAdmin, setIsAdmin] = useState(false);

  // 관리자 메뉴: 서버가 관리자라고 답할 때만 보임 (관리자 목록은 서버에만 있음)
  useEffect(() => {
    if (!user.isAuthenticated) {
      setIsAdmin(false);
      return;
    }
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/admin/me', { headers: await getCurrentAuthHeaders(), cache: 'no-store' });
        const data = await res.json();
        if (active) setIsAdmin(Boolean(data?.isAdmin));
      } catch {
        if (active) setIsAdmin(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [user.isAuthenticated, user.id]);

  useEffect(() => {
    const load = () => {
      setBookmarkCount(getBookmarkedIds().length);
      const s = getAlertSettings();
      const parts = [
        s.keyword.enabled ? `키워드 ${getKeywordAlerts().length}개` : '키워드 끔',
        s.dday.enabled ? `D-Day ${s.dday.daysBefore.length ? s.dday.daysBefore.map((d) => (d === 0 ? '당일' : `${d}일 전`)).join('·') : '없음'}` : 'D-Day 끔',
      ];
      setAlertSummary(parts.join(' / '));
    };
    load();
    window.addEventListener('dsu_bookmarks_updated', load);
    return () => window.removeEventListener('dsu_bookmarks_updated', load);
  }, []);

  return (
    <main className="min-h-screen bg-slate-50 flex flex-col pb-24">
      <Header title="마이" />

      <div className="p-4 space-y-5">
        <ProfileCard />

        <MenuList
          title="내 활동"
          items={[
            { href: '/bookmarks', label: '보관함', icon: Bookmark, description: '스크랩한 공지', badge: bookmarkCount },
            { href: '/my/reviews', label: '내 리뷰', icon: Star, description: '내가 쓴 학식 리뷰 보기·수정·삭제' },
            { href: '/my/notifications', label: '알림 설정', icon: BellRing, description: alertSummary || '공지 키워드 · 캘린더 D-Day' },
          ]}
        />

        {isAdmin && (
          <MenuList
            title="운영"
            items={[{ href: '/admin', label: '관리자 대시보드', icon: LayoutDashboard, description: '크롤링 상태 · 신고 · 자주 쓰는 기능' }]}
          />
        )}

        <ThemeSelect />

        <MenuList
          title="고객지원"
          items={[
            { href: '/my/feedback', label: '문의 및 피드백', icon: MessageSquareText, description: '버그 제보, 기능 제안, 정보 오류 신고' },
            { href: '/my/about', label: '앱 정보', icon: Info, description: '버전, 데이터 출처, 업데이트 시각' },
          ]}
        />

        <MenuList
          title="약관 및 정책"
          items={[
            { href: '/my/terms', label: '이용약관', icon: FileText },
            { href: '/my/privacy', label: '개인정보처리방침', icon: ShieldCheck },
          ]}
        />
      </div>
    </main>
  );
}
