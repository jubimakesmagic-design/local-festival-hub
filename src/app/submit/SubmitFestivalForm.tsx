"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  CheckCircle,
  Compass,
  FileText,
  Info,
  MapPin,
  Send,
} from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { submitFestivalAction } from "./actions";

const REGION_SUGGESTIONS = [
  "서울 종로구",
  "서울 마포구",
  "서울 송파구",
  "부산 해운대구",
  "부산 수영구",
  "대구 중구",
  "인천 연수구",
  "광주 동구",
  "대전 중구",
  "대전 유성구",
  "울산 남구",
  "세종",
  "경기 수원시",
  "경기 가평군",
  "경기 파주시",
  "강원 강릉시",
  "강원 춘천시",
  "강원 화천군",
  "충북 청주시",
  "충남 공주시",
  "충남 보령시",
  "전북 전주시",
  "전남 순천시",
  "전남 여수시",
  "경북 경주시",
  "경북 안동시",
  "경남 진주시",
  "제주 서귀포시",
];

type CategoryValue = "FOOD" | "CULTURE" | "ART" | "MUSIC" | "NATURE" | "OTHER";

interface FormState {
  name: string;
  description: string;
  region: string;
  address: string;
  startDate: string;
  endDate: string;
  category: CategoryValue;
  sourceUrl: string;
  submitterEmail: string;
  submitterContact: string;
}

const INITIAL_FORM_STATE: FormState = {
  name: "",
  description: "",
  region: "",
  address: "",
  startDate: "",
  endDate: "",
  category: "FOOD",
  sourceUrl: "",
  submitterEmail: "",
  submitterContact: "",
};

export function SubmitFestivalForm({ isWritable }: { isWritable: boolean }) {
  const [formData, setFormData] = useState<FormState>(INITIAL_FORM_STATE);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [isSuccess, setIsSuccess] = useState(false);

  if (!isWritable) {
    return (
      <div className="mx-auto max-w-lg rounded-lg border border-border bg-card p-8 text-center shadow-sm space-y-5">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <AlertTriangle size={24} />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-bold text-foreground">
            현재 환경에서는 온라인 제보 접수가 닫혀 있습니다
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            읽기 전용 배포 환경으로 실행 중이어서 새로운 제보를 저장할 수 없습니다. 등록된 전국 축제 목록은 정상적으로 검색하실 수 있습니다.
          </p>
        </div>
        <Link
          href="/"
          className="press-button inline-flex h-11 w-full items-center justify-center rounded-lg px-4 text-sm font-semibold"
        >
          축제 목록 둘러보기
        </Link>
      </div>
    );
  }

  const handleStartDateChange = (nextStart: string) => {
    setFormData((prev) => ({
      ...prev,
      startDate: nextStart,
      endDate: !prev.endDate || prev.endDate < nextStart ? nextStart : prev.endDate,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!formData.name.trim()) {
      setErrorMsg("축제명을 입력해 주세요.");
      return;
    }
    if (!formData.region.trim()) {
      setErrorMsg("개최 지역(예: 전남 나주시, 대전 유성구)을 입력해 주세요.");
      return;
    }
    if (!formData.startDate) {
      setErrorMsg("행사 시작일을 선택해 주세요.");
      return;
    }

    setIsLoading(true);
    try {
      const res = await submitFestivalAction({
        ...formData,
        endDate: formData.endDate || formData.startDate,
      });
      if (res.success) {
        setIsSuccess(true);
      } else {
        setErrorMsg(res.error || "제보 저장 중 오류가 발생했습니다.");
      }
    } catch (err) {
      console.error(err);
      setErrorMsg("네트워크 연결을 확인하고 다시 시도해 주세요.");
    } finally {
      setIsLoading(false);
    }
  };

  if (isSuccess) {
    return (
      <div className="mx-auto w-full max-w-md space-y-6 rounded-lg border border-border bg-card p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-lg bg-accent/15 text-accent">
          <CheckCircle size={32} />
        </div>

        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-foreground">제보가 접수되었습니다</h2>
          <p className="text-sm leading-6 text-muted-foreground">
            보내주신 정보는 관리자 출처 확인을 거친 뒤 축제 목록에 반영됩니다.
          </p>
        </div>

        <div className="flex flex-col gap-2 border-t border-border/40 pt-4">
          <Link
            href="/"
            className="press-button flex h-11 w-full items-center justify-center rounded-lg text-sm font-semibold"
          >
            목록으로 돌아가기
          </Link>
          <button
            type="button"
            onClick={() => {
              setIsSuccess(false);
              setFormData(INITIAL_FORM_STATE);
            }}
            className="cursor-pointer py-2 text-sm font-medium text-primary hover:underline"
          >
            다른 축제 제보하기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative space-y-6 overflow-hidden rounded-lg border border-border bg-card p-6 shadow-sm md:p-8">
      <div className="mb-4 border-b border-border pb-4">
        <h2 className="flex items-center space-x-1.5 text-sm font-semibold text-foreground">
          <FileText size={15} className="shrink-0 text-primary" />
          <span>제보 내용 작성</span>
        </h2>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5 text-sm font-medium">
        <div className="space-y-1.5">
          <label
            htmlFor="submit-name"
            className="flex items-center space-x-1 text-sm font-semibold text-foreground"
          >
            <span>행사/축제 명칭</span>
            <span className="font-bold text-primary">*</span>
          </label>
          <Input
            id="submit-name"
            name="name"
            maxLength={120}
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            placeholder="예: 영산포 홍어·한우축제, 성북동 플리마켓"
            className="border-border bg-background"
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="submit-region"
              className="flex items-center space-x-1 text-sm font-semibold text-foreground"
            >
              <MapPin size={14} className="text-primary/80" />
              <span>개최 행정지역</span>
              <span className="font-bold text-primary">*</span>
            </label>
            <Input
              id="submit-region"
              name="region"
              list="korea-region-suggestions"
              maxLength={60}
              value={formData.region}
              onChange={(e) => setFormData({ ...formData, region: e.target.value })}
              placeholder="예: 전남 나주시, 대전 유성구"
              className="border-border bg-background"
              required
            />
            <datalist id="korea-region-suggestions">
              {REGION_SUGGESTIONS.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="submit-category"
              className="flex items-center space-x-1 text-sm font-semibold text-foreground"
            >
              <Compass size={14} className="text-primary/80" />
              <span>축제 카테고리</span>
              <span className="font-bold text-primary">*</span>
            </label>
            <Select
              id="submit-category"
              name="category"
              value={formData.category}
              onChange={(e) =>
                setFormData({ ...formData, category: e.target.value as CategoryValue })
              }
              className="border-border bg-background text-sm font-medium"
            >
              <option value="FOOD">먹거리 축제</option>
              <option value="NATURE">자연/경관</option>
              <option value="CULTURE">전통/문화</option>
              <option value="ART">전시/예술</option>
              <option value="MUSIC">공연/음악</option>
              <option value="OTHER">기타 행사</option>
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="submit-address" className="block text-sm font-semibold text-foreground">
            상세 주소 또는 행사 장소 (선택)
          </label>
          <Input
            id="submit-address"
            name="address"
            autoComplete="street-address"
            maxLength={200}
            value={formData.address}
            onChange={(e) => setFormData({ ...formData, address: e.target.value })}
            placeholder="예: 영산강 둔치체육공원 야외광장"
            className="border-border bg-background"
          />
        </div>

        <fieldset className="space-y-2">
          <legend className="flex items-center space-x-1 text-sm font-semibold text-foreground">
            <Calendar size={14} className="text-primary/80" />
            <span>행사 개최 기간</span>
            <span className="font-bold text-primary">*</span>
          </legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="submit-start-date" className="block text-xs text-muted-foreground">
                시작일
              </label>
              <Input
                id="submit-start-date"
                name="startDate"
                type="date"
                value={formData.startDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className="border-border bg-background"
                required
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="submit-end-date" className="block text-xs text-muted-foreground">
                종료일 (당일 행사는 시작일과 동일)
              </label>
              <Input
                id="submit-end-date"
                name="endDate"
                type="date"
                min={formData.startDate || undefined}
                value={formData.endDate}
                onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                className="border-border bg-background"
                required
              />
            </div>
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <label
            htmlFor="submit-description"
            className="block text-sm font-semibold text-foreground"
          >
            행사 소개 내용 (선택)
          </label>
          <textarea
            id="submit-description"
            name="description"
            maxLength={2000}
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            placeholder="축제의 주요 프로그램, 입장료, 주차/셔틀 안내 등 도움이 되는 정보를 적어주세요."
            className="flex min-h-[112px] w-full rounded-lg border border-border bg-background px-4 py-3 text-base ring-offset-background transition-colors placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="submit-source-url"
            className="flex items-center space-x-1 text-sm font-semibold text-foreground"
          >
            <span>확인 가능한 공식 안내 URL (권장)</span>
            <span title="지자체 공지, 공식 홈페이지, 지역 언론 기사 주소를 첨부하면 신뢰도 점수가 높게 책정되어 빠르게 승인됩니다.">
              <Info size={12} className="cursor-help text-muted-foreground" />
            </span>
          </label>
          <Input
            id="submit-source-url"
            name="sourceUrl"
            type="url"
            autoComplete="url"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={500}
            value={formData.sourceUrl}
            onChange={(e) => setFormData({ ...formData, sourceUrl: e.target.value })}
            placeholder="https://www.example.go.kr/festival"
            className="border-border bg-background"
          />
        </div>

        <fieldset className="space-y-3 border-t border-border pt-4">
          <legend className="text-sm font-semibold text-foreground">
            제보자 연락처 (선택)
          </legend>
          <p className="text-xs leading-5 text-muted-foreground">
            입력하신 이메일·전화번호는 관리자 확인 용도로만 사용되며 외부 축제 페이지에는 공개되지 않습니다.
          </p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="submit-email" className="block text-xs text-muted-foreground">
                이메일 주소
              </label>
              <Input
                id="submit-email"
                name="submitterEmail"
                type="email"
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={120}
                value={formData.submitterEmail}
                onChange={(e) => setFormData({ ...formData, submitterEmail: e.target.value })}
                placeholder="name@example.com"
                className="border-border bg-background"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="submit-contact" className="block text-xs text-muted-foreground">
                전화번호
              </label>
              <Input
                id="submit-contact"
                name="submitterContact"
                type="tel"
                autoComplete="tel"
                maxLength={40}
                value={formData.submitterContact}
                onChange={(e) => setFormData({ ...formData, submitterContact: e.target.value })}
                placeholder="010-0000-0000"
                className="border-border bg-background"
              />
            </div>
          </div>
        </fieldset>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/25 bg-destructive/10 p-3.5 text-sm font-medium text-destructive"
          >
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={isLoading}
          className="flex h-12 w-full cursor-pointer items-center justify-center space-x-2 rounded-lg border border-primary bg-primary text-base font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/92 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Send size={15} className="shrink-0" />
          <span>{isLoading ? "저장 중..." : "제보 제출하기"}</span>
        </button>
      </form>
    </div>
  );
}
