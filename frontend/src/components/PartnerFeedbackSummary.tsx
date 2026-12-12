import React, { useEffect, useState } from 'react';
import {
  Star,
  ShieldCheck,
  Smile,
  ChevronDown,
  ChevronUp,
  UserCheck,
} from 'lucide-react';
import { db } from '../firebase';
import { collection, getDocs, query } from 'firebase/firestore';

export interface FeedbackItem {
  id: string;
  orderId: string;
  category?: string;
  contractTitle: string;
  productName: string;
  farmerId: string;
  farmerName: string;
  buyerId: string;
  buyerName: string;
  fromRole: 'farmer' | 'buyer';
  fromName: string;
  toRole: 'farmer' | 'buyer';
  toName: string;
  rating: number;
  comment: string;
  sentiment: 'positive' | 'neutral' | 'negative';
  sentimentScore: number;
  createdAt: string;
}

interface PartnerFeedbackSummaryProps {
  partnerName: string;
  partnerRole: 'buyer' | 'farmer';
  category?: string;
  compact?: boolean;
}

export function PartnerFeedbackSummary({
  partnerName,
  partnerRole,
  category,
  compact = false,
}: PartnerFeedbackSummaryProps) {
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchPartnerFeedbacks = async () => {
      try {
        const localFBStr = localStorage.getItem('app_feedbacks');
        let localFB: FeedbackItem[] = localFBStr ? JSON.parse(localFBStr) : [];
        localFB = localFB.filter((item) => !['fb-1', 'fb-2', 'fb-3'].includes(item.id));

        try {
          const q = query(collection(db, 'feedbacks'));
          const snapshot = await getDocs(q);
          const fsData: FeedbackItem[] = snapshot.docs.map((doc) => ({
            id: doc.id,
            ...doc.data(),
          })) as FeedbackItem[];

          const realFsData = fsData.filter((item) => !['fb-1', 'fb-2', 'fb-3'].includes(item.id));
          if (realFsData.length > 0) {
            const map = new Map<string, FeedbackItem>();
            [...localFB, ...realFsData].forEach((item) => map.set(item.id, item));
            localFB = Array.from(map.values());
          }
        } catch (e) {
          console.warn('Firestore partner feedbacks fetch fallback:', e);
        }

        setFeedbacks(localFB);
      } catch (err) {
        console.error('Error fetching partner feedbacks:', err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchPartnerFeedbacks();
  }, [partnerName]);

  // Filter feedbacks strictly given TO this specific partner & role
  const partnerReviews = feedbacks.filter((f) => {
    // 1. Role Match
    const isTargetedToRole = f.toRole
      ? f.toRole === partnerRole
      : (partnerRole === 'buyer' ? f.fromRole === 'farmer' : f.fromRole === 'buyer');

    if (!isTargetedToRole) return false;

    // 2. Category Match
    if (category && f.category && f.category !== category) {
      return false;
    }

    // 3. Partner Account Name Isolation
    if (partnerName && partnerName.trim()) {
      const pNameLower = partnerName.trim().toLowerCase();
      const toNameLower = (f.toName || '').toLowerCase();
      const buyerNameLower = (f.buyerName || '').toLowerCase();
      const farmerNameLower = (f.farmerName || '').toLowerCase();

      const isAccountMatch =
        toNameLower === pNameLower ||
        (partnerRole === 'buyer' && buyerNameLower === pNameLower) ||
        (partnerRole === 'farmer' && farmerNameLower === pNameLower);

      if (!isAccountMatch) return false;
    }

    return true;
  });

  const totalCount = partnerReviews.length;

  // Calculate unique number of persons who gave reviews
  const uniquePersons = new Set(partnerReviews.map((f) => f.fromName || f.fromRole));
  const reviewerCount = uniquePersons.size;

  // New buyer/farmer rating defaults strictly to 0.0 when 0 reviews exist
  const avgRating =
    totalCount > 0
      ? (partnerReviews.reduce((acc, curr) => acc + curr.rating, 0) / totalCount).toFixed(1)
      : '0.0';

  const positiveCount = partnerReviews.filter((f) => f.sentiment === 'positive').length;
  const posPct = totalCount > 0 ? Math.round((positiveCount / totalCount) * 100) : 0;

  if (compact) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-gray-700 bg-amber-50/80 px-2.5 py-1 rounded-full border border-amber-200/60 font-semibold">
        <Star size={13} className={totalCount > 0 ? "fill-amber-400 text-amber-500" : "text-gray-300"} />
        <span className="font-extrabold text-amber-900">{avgRating}</span>
        <span className="text-gray-400">•</span>
        <span className="text-gray-600 font-medium">
          {totalCount > 0
            ? `${totalCount} review${totalCount === 1 ? '' : 's'} given by ${reviewerCount} person${reviewerCount === 1 ? '' : 's'}`
            : '0 reviews given by 0 persons'}
        </span>
      </div>
    );
  }

  return (
    <div className="bg-gradient-to-br from-emerald-50/60 via-white to-amber-50/40 rounded-2xl p-4 md:p-5 border border-emerald-200/80 shadow-xs space-y-3">
      {/* Header Info */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center font-bold shadow-xs">
            <Star size={16} className={totalCount > 0 ? "fill-current text-amber-500" : "text-gray-300"} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="font-bold text-gray-900 text-sm md:text-base">
                {partnerName} Trust & Reviews
              </h4>
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1">
                <ShieldCheck size={12} /> Verified {partnerRole}
              </span>
            </div>
            <p className="text-xs text-gray-600 font-medium mt-0.5 flex items-center gap-1">
              <UserCheck size={13} className="text-emerald-600" />
              {totalCount > 0
                ? `${totalCount} review${totalCount === 1 ? '' : 's'} given by ${reviewerCount} person${reviewerCount === 1 ? '' : 's'}`
                : '0 reviews given by 0 persons'}
            </p>
          </div>
        </div>

        {/* Rating Score Badge */}
        <div className="text-right shrink-0">
          <div className="flex items-baseline gap-1">
            <span className="text-xl font-black text-gray-900">{avgRating}</span>
            <span className="text-xs font-bold text-gray-400">/ 5.0</span>
          </div>
          <div className="flex items-center gap-0.5 text-amber-400 justify-end">
            {[1, 2, 3, 4, 5].map((s) => (
              <Star
                key={s}
                size={11}
                className={s <= Math.round(Number(avgRating)) && totalCount > 0 ? 'fill-current text-amber-400' : 'text-gray-200'}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Trust Stats Bar */}
      <div className="flex items-center justify-between text-xs bg-white p-2.5 rounded-xl border border-gray-100 shadow-2xs">
        <span className="flex items-center gap-1 text-emerald-700 font-bold">
          <Smile size={14} /> {posPct}% Positive Sentiment
        </span>
        <span className="text-gray-600 font-semibold">
          {totalCount > 0
            ? `${totalCount} Review${totalCount === 1 ? '' : 's'} (${reviewerCount} Person${reviewerCount === 1 ? '' : 's'})`
            : '0 Persons Have Reviewed'}
        </span>
      </div>

      {/* Reviews List & Expand Toggle */}
      {partnerReviews.length > 0 ? (
        <div className="space-y-2">
          <div className="flex justify-between items-center text-xs font-bold text-gray-600 pt-1">
            <span>Recent Partner Ratings ({reviewerCount} Person{reviewerCount === 1 ? '' : 's'}):</span>
            <button
              onClick={() => setIsExpanded(!isExpanded)}
              className="text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer font-semibold"
            >
              {isExpanded ? (
                <>
                  Hide Reviews <ChevronUp size={14} />
                </>
              ) : (
                <>
                  View All ({totalCount}) <ChevronDown size={14} />
                </>
              )}
            </button>
          </div>

          {/* Render 1 review preview or expanded list */}
          {(isExpanded ? partnerReviews : partnerReviews.slice(0, 1)).map((fb) => (
            <div
              key={fb.id}
              className="p-3 bg-white rounded-xl border border-gray-100 space-y-1.5 text-xs shadow-2xs"
            >
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-gray-900">{fb.fromName}</span>
                  <span className="px-1.5 py-0.2 rounded bg-gray-100 text-gray-600 uppercase text-[9px] font-bold">
                    {fb.fromRole}
                  </span>
                </div>
                <div className="flex items-center gap-0.5 text-amber-400">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      size={10}
                      className={s <= fb.rating ? 'fill-current' : 'text-gray-200'}
                    />
                  ))}
                  <span className="font-bold text-gray-700 ml-1">{fb.rating}.0</span>
                </div>
              </div>
              <p className="text-gray-700 italic">"{fb.comment}"</p>
              <div className="flex justify-between items-center text-[10px] text-gray-400">
                <span>Product: {fb.productName}</span>
                <span>{new Date(fb.createdAt).toLocaleDateString()}</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="p-3 bg-white/80 rounded-xl border border-gray-100 text-center text-xs text-gray-500">
          <p className="font-semibold text-gray-800">
            Rating: 0.0 • 0 reviews given by 0 persons
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">
            This is a new {partnerRole}. Ratings and reviews will update automatically when accepted orders are completed.
          </p>
        </div>
      )}
    </div>
  );
}
