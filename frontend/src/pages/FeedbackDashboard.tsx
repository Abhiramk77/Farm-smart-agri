import React, { useEffect, useState } from 'react';
import {
  Star,
  MessageSquare,
  TrendingUp,
  ShieldCheck,
  Award,
  Plus,
  X,
  Loader2,
  ThumbsUp,
  Smile,
  Meh,
  Frown,
  CheckCircle2,
  UserCheck,
  Send,
  Sparkles,
  ShoppingBag,
  ArrowRight,
  Filter,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { contractService, Contract, sanitizeContract } from '../api/services';
import { db } from '../firebase';
import { collection, addDoc, getDocs, query } from 'firebase/firestore';

export interface FeedbackItem {
  id: string;
  orderId: string;
  category: string;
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
  rating: number; // 1-5
  comment: string;
  sentiment: 'positive' | 'neutral' | 'negative';
  sentimentScore: number; // 0-100
  createdAt: string;
}

const CATEGORY_NAMES: Record<string, string> = {
  poultry: 'Poultry',
  agriculture: 'Agriculture',
  dairy: 'Dairy',
  aquaculture: 'Aquaculture',
};

// Simple NLP Sentiment Analyzer
export function analyzeSentiment(text: string, rating: number): {
  sentiment: 'positive' | 'neutral' | 'negative';
  score: number;
} {
  const lower = text.toLowerCase();
  const posWords = [
    'great', 'excellent', 'fresh', 'best', 'good', 'fast', 'reliable',
    'honest', 'quality', 'timely', 'satisfied', 'perfect', 'smooth',
    'top', 'amazing', 'super', 'polite', 'healthy', 'quick', 'recommended',
    'accepted', 'fair', 'cooperative',
  ];
  const negWords = [
    'bad', 'late', 'damaged', 'poor', 'slow', 'delay', 'waste', 'fraud',
    'disappointed', 'wrong', 'rotten', 'terrible', 'fake', 'worst', 'issue',
  ];

  let posCount = 0;
  let negCount = 0;

  posWords.forEach((w) => {
    if (lower.includes(w)) posCount++;
  });
  negWords.forEach((w) => {
    if (lower.includes(w)) negCount++;
  });

  let baseScore = rating * 20;
  if (posCount > negCount) baseScore = Math.min(100, baseScore + posCount * 5);
  if (negCount > posCount) baseScore = Math.max(10, baseScore - negCount * 15);

  if (baseScore >= 70 || rating >= 4) {
    return { sentiment: 'positive', score: baseScore };
  } else if (baseScore <= 45 || rating <= 2) {
    return { sentiment: 'negative', score: baseScore };
  }
  return { sentiment: 'neutral', score: baseScore };
}

export function FeedbackDashboard() {
  const { user } = useAuth();
  const isBuyer = user?.role === 'buyer';

  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [acceptedOrders, setAcceptedOrders] = useState<Contract[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Active Farming Category (e.g. Agriculture, Poultry, Dairy, Aquaculture, or All for Buyers)
  const farmerCategory = user?.category || localStorage.getItem('mock_category') || 'agriculture';
  const [selectedCategory, setSelectedCategory] = useState<string>(isBuyer ? 'all' : farmerCategory);

  const categoryLabel = selectedCategory === 'all'
    ? 'All'
    : CATEGORY_NAMES[selectedCategory] || (selectedCategory ? selectedCategory.charAt(0).toUpperCase() + selectedCategory.slice(1) : 'Agriculture');

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Contract | null>(null);
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sentimentFilter, setSentimentFilter] = useState<'all' | 'positive' | 'neutral' | 'negative'>('all');

  const userId = user?.id || localStorage.getItem('mock_user_id') || '';
  const userEmail = user?.email || localStorage.getItem('mock_user_email') || '';
  const userName = user?.name || localStorage.getItem('mock_user_name') || (isBuyer ? 'Anita Buyer' : 'Ravi Farmer');

  // Load Feedbacks & Accepted Orders
  useEffect(() => {
    const fetchFeedbacksAndOrders = async () => {
      setIsLoading(true);
      try {
        const allContracts = await contractService.getContracts();
        const sanitized = allContracts.map(sanitizeContract);

        const acceptedIdsKey = `accepted_contracts_${userId}`;
        const myAcceptedIds: string[] = JSON.parse(
          localStorage.getItem(acceptedIdsKey) || '[]'
        );

        // Filter contracts for feedback modal
        const acceptedOrCompleted = sanitized.filter((c) => {
          // Farmers scope to their specific domain; Buyers view all or selected category
          if (!isBuyer && c.category && c.category !== farmerCategory) {
            return false;
          }
          if (isBuyer && selectedCategory !== 'all' && c.category && c.category !== selectedCategory) {
            return false;
          }

          // Must be active or completed (accepted)
          const isAcceptedStatus = c.status === 'active' || c.status === 'completed' || c.progress === 'delivered';
          if (!isAcceptedStatus) return false;

          // Account match
          if (!isBuyer) {
            const matchesFarmerId = c.farmerId && (c.farmerId === userId || c.farmerId === userEmail);
            const matchesFarmerName = c.farmerName && c.farmerName.toLowerCase() === userName.toLowerCase();
            const isLocallyAccepted = myAcceptedIds.includes(c.id);

            if (c.farmerId || c.farmerName) {
              return matchesFarmerId || matchesFarmerName || isLocallyAccepted;
            }
            return isLocallyAccepted;
          } else {
            const matchesBuyerId = c.buyerId && (c.buyerId === userId || c.buyerId === userEmail);
            const matchesBuyerName = c.buyerName && c.buyerName.toLowerCase() === userName.toLowerCase();
            if (c.buyerId || c.buyerName) {
              return matchesBuyerId || matchesBuyerName;
            }
            return true;
          }
        });
        setAcceptedOrders(acceptedOrCompleted);

        // Load feedbacks from localStorage & Firestore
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
          console.warn('Firestore feedbacks fetch fallback:', e);
        }

        setFeedbacks(localFB);
      } catch (err) {
        console.error('Error fetching feedbacks:', err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchFeedbacksAndOrders();
  }, [user, userId, userEmail, userName, farmerCategory, isBuyer, selectedCategory]);

  // Live Sentiment Preview
  const liveSentiment = analyzeSentiment(comment, rating);

  // Check if a specific order already has feedback from the current user role
  const hasFeedbackForOrder = (orderId: string) => {
    return feedbacks.some(
      (f) => f.orderId === orderId && f.fromRole === (user?.role || 'farmer')
    );
  };

  const currentRole = isBuyer ? 'buyer' : 'farmer';

  // Strict Account & Category Isolation Rule:
  const categoryFeedbacks = feedbacks.filter((f) => {
    // 1. Role Isolation Check
    const isReceivedByCurrentRole = f.toRole
      ? f.toRole === currentRole
      : isBuyer ? f.fromRole === 'farmer' : f.fromRole === 'buyer';

    if (!isReceivedByCurrentRole) return false;

    // 2. Category Scope Check (Buyers default to 'all' categories)
    if (selectedCategory !== 'all' && f.category && f.category !== selectedCategory) {
      return false;
    }

    // 3. Strict Account Name / ID Isolation Check
    if (userName || userId || userEmail) {
      const uNameLower = (userName || '').trim().toLowerCase();
      const uIdLower = (userId || '').trim().toLowerCase();
      const uEmailLower = (userEmail || '').trim().toLowerCase();

      const toNameLower = (f.toName || '').toLowerCase();
      const targetIdLower = (isBuyer ? f.buyerId : f.farmerId || '').toLowerCase();
      const targetNameLower = (isBuyer ? f.buyerName : f.farmerName || '').toLowerCase();

      const matchesAccount =
        (uNameLower && toNameLower === uNameLower) ||
        (uNameLower && targetNameLower === uNameLower) ||
        (uIdLower && targetIdLower === uIdLower) ||
        (uEmailLower && targetIdLower === uEmailLower);

      if (!matchesAccount) return false;
    }

    return true;
  });

  const displayFeedbacks = sentimentFilter === 'all'
    ? categoryFeedbacks
    : categoryFeedbacks.filter((f) => f.sentiment === sentimentFilter);

  // Compute Analytics Metrics
  const totalCount = categoryFeedbacks.length;
  const uniquePersons = new Set(categoryFeedbacks.map((f) => f.fromName || f.fromRole));
  const reviewerCount = uniquePersons.size;
  const avgRating = totalCount > 0
    ? (categoryFeedbacks.reduce((acc, curr) => acc + curr.rating, 0) / totalCount).toFixed(1)
    : '0.0';

  const positiveCount = categoryFeedbacks.filter((f) => f.sentiment === 'positive').length;
  const neutralCount = categoryFeedbacks.filter((f) => f.sentiment === 'neutral').length;
  const negativeCount = categoryFeedbacks.filter((f) => f.sentiment === 'negative').length;

  const posPct = totalCount > 0 ? Math.round((positiveCount / totalCount) * 100) : 0;
  const neuPct = totalCount > 0 ? Math.round((neutralCount / totalCount) * 100) : 0;
  const negPct = totalCount > 0 ? Math.round((negativeCount / totalCount) * 100) : 0;

  // Open modal pre-bound to an accepted order
  const handleOpenOrderFeedback = (order: Contract) => {
    setSelectedOrder(order);
    setRating(5);
    setComment('');
    setShowModal(true);
  };

  // Handle Feedback Submission
  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) {
      alert('Feedback must be tied strictly to an accepted contract/order.');
      return;
    }
    if (!comment.trim()) {
      alert('Please enter your review feedback.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { sentiment, score } = analyzeSentiment(comment, rating);
      const newFB: Omit<FeedbackItem, 'id'> = {
        orderId: selectedOrder.id,
        category: selectedOrder.category || farmerCategory,
        contractTitle: `${selectedOrder.product} Order`,
        productName: selectedOrder.product,
        farmerId: selectedOrder.farmerId || 'farmer-1',
        farmerName: selectedOrder.farmerName || 'Ravi Farmer',
        buyerId: selectedOrder.buyerId || 'buyer-1',
        buyerName: selectedOrder.buyerName || 'Anita Buyer',
        fromRole: user?.role || 'farmer',
        fromName: userName,
        toRole: user?.role === 'buyer' ? 'farmer' : 'buyer',
        toName: isBuyer ? (selectedOrder.farmerName || 'Farmer') : (selectedOrder.buyerName || 'Buyer'),
        rating,
        comment: comment.trim(),
        sentiment,
        sentimentScore: score,
        createdAt: new Date().toISOString(),
      };

      let createdId = `fb-${Date.now()}`;
      try {
        const docRef = await addDoc(collection(db, 'feedbacks'), newFB);
        createdId = docRef.id;
      } catch (e) {
        console.warn('Firestore feedback add fallback to local:', e);
      }

      const fullFB: FeedbackItem = { id: createdId, ...newFB };
      const updatedList = [fullFB, ...feedbacks];
      setFeedbacks(updatedList);
      localStorage.setItem('app_feedbacks', JSON.stringify(updatedList));

      setShowModal(false);
      setSelectedOrder(null);
      setComment('');
      setRating(5);
    } catch (err) {
      console.error(err);
      alert('Failed to submit feedback. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 text-primary animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto pb-24 space-y-8">
      {/* Buyer All-Category Filter Tabs */}
      {isBuyer && (
        <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">
              Domain Filter:
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto">
              <button
                onClick={() => setSelectedCategory('all')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  selectedCategory === 'all'
                    ? 'bg-emerald-800 text-white shadow-md'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                <Sparkles size={14} /> All Categories
              </button>
              {['agriculture', 'dairy', 'aquaculture', 'poultry'].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer capitalize flex items-center gap-1.5 ${
                    selectedCategory === cat
                      ? 'bg-emerald-800 text-white shadow-md'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
          <span className="text-xs text-gray-500 font-medium">
            Showing feedback received from Farmers across {selectedCategory === 'all' ? 'all farming sectors' : `${selectedCategory} sector`}
          </span>
        </div>
      )}

      {/* Header Banner */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-gradient-to-r from-emerald-900 via-teal-900 to-emerald-950 p-6 md:p-8 rounded-3xl text-white shadow-xl relative overflow-hidden">
        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-2">
            <span className="px-3 py-1 bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 rounded-full text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles size={14} /> {categoryLabel} Farming • Sentiment Analytics
            </span>
          </div>
          <h1 className="text-2xl md:text-4xl font-extrabold tracking-tight">
            {categoryLabel} {isBuyer ? 'Buyer' : 'Farmer'} Feedback
          </h1>
          <p className="text-emerald-100/80 text-sm md:text-base mt-1 max-w-2xl">
            Only accepted {categoryLabel.toLowerCase()} contracts between realized Farmers and Buyers can receive feedback and trust ratings.
          </p>
        </div>

        {acceptedOrders.length > 0 && (
          <button
            onClick={() => handleOpenOrderFeedback(acceptedOrders[0])}
            className="relative z-10 px-5 py-3 bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-bold rounded-2xl shadow-lg transition-all flex items-center gap-2 text-sm shrink-0 cursor-pointer"
          >
            <Plus size={18} /> Give Feedback for Accepted Order
          </button>
        )}
      </div>

      {/* Acceptance Rate & Domain Isolation Banner */}
      <div className="bg-gradient-to-r from-amber-500/10 via-emerald-500/10 to-teal-500/10 border border-emerald-500/20 rounded-3xl p-5 md:p-6 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md">
            <TrendingUp size={24} />
          </div>
          <div>
            <h3 className="font-bold text-gray-900 text-base md:text-lg">
              {categoryLabel} Contract Acceptance Boost (+35%) 📈
            </h3>
            <p className="text-xs md:text-sm text-gray-600">
              Only products belonging to active {categoryLabel.toLowerCase()} contracts accepted by the farmer are eligible for reviews. Un-accepted contracts are excluded.
            </p>
          </div>
        </div>
        <div className="bg-white px-4 py-2 rounded-2xl border border-emerald-200 shadow-xs flex items-center gap-2 shrink-0">
          <ShieldCheck className="text-emerald-600" size={20} />
          <span className="text-xs font-bold text-emerald-800 uppercase tracking-wide">
            Verified {categoryLabel} Realized Contracts
          </span>
        </div>
      </div>

      {/* Key Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Rating Card */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100">
          <div className="flex justify-between items-center mb-3">
            <span className="text-gray-500 text-sm font-medium">{categoryLabel} Rating</span>
            <div className="w-9 h-9 bg-amber-100 text-amber-600 rounded-xl flex items-center justify-center">
              <Star size={18} className="fill-current" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-gray-900">{avgRating}</span>
            <span className="text-sm font-bold text-gray-400">/ 5.0</span>
          </div>
          <div className="flex items-center gap-1 text-amber-400 mt-2">
            {[1, 2, 3, 4, 5].map((s) => (
              <Star key={s} size={14} className={s <= Math.round(Number(avgRating)) && totalCount > 0 ? 'fill-current' : 'text-gray-200'} />
            ))}
            <span className="text-xs text-gray-500 font-medium ml-1">
              ({totalCount} review{totalCount === 1 ? '' : 's'} given by {reviewerCount} person{reviewerCount === 1 ? '' : 's'})
            </span>
          </div>
        </div>

        {/* Positive Sentiment */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100">
          <div className="flex justify-between items-center mb-3">
            <span className="text-gray-500 text-sm font-medium">Positive Sentiment</span>
            <div className="w-9 h-9 bg-emerald-100 text-emerald-600 rounded-xl flex items-center justify-center">
              <Smile size={18} />
            </div>
          </div>
          <p className="text-3xl font-black text-emerald-600">{posPct}%</p>
          <p className="text-xs text-emerald-700 font-medium mt-2">
            😊 {positiveCount} Positive reviews
          </p>
        </div>

        {/* Neutral Sentiment */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100">
          <div className="flex justify-between items-center mb-3">
            <span className="text-gray-500 text-sm font-medium">Neutral Sentiment</span>
            <div className="w-9 h-9 bg-amber-100 text-amber-600 rounded-xl flex items-center justify-center">
              <Meh size={18} />
            </div>
          </div>
          <p className="text-3xl font-black text-amber-600">{neuPct}%</p>
          <p className="text-xs text-amber-700 font-medium mt-2">
            😐 {neutralCount} Standard reviews
          </p>
        </div>

        {/* Negative Sentiment */}
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100">
          <div className="flex justify-between items-center mb-3">
            <span className="text-gray-500 text-sm font-medium">Negative Sentiment</span>
            <div className="w-9 h-9 bg-rose-100 text-rose-600 rounded-xl flex items-center justify-center">
              <Frown size={18} />
            </div>
          </div>
          <p className="text-3xl font-black text-rose-600">{negPct}%</p>
          <p className="text-xs text-rose-700 font-medium mt-2">
            😟 {negativeCount} Areas for improvement
          </p>
        </div>
      </div>

      {/* Section 1: Accepted Orders Awaiting Feedback */}
      <div className="space-y-4">
        <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
          <ShoppingBag className="text-emerald-600" size={20} />
          Accepted {categoryLabel} Contracts (Realized by Farmer)
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {acceptedOrders.map((ord) => {
            const alreadyReviewed = hasFeedbackForOrder(ord.id);
            return (
              <div
                key={ord.id}
                className="bg-white p-5 rounded-3xl shadow-sm border border-gray-100 flex flex-col justify-between space-y-4 hover:border-emerald-300 transition-all"
              >
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-3">
                    <img
                      src={ord.productImage}
                      alt={ord.product}
                      className="w-14 h-14 rounded-2xl object-cover"
                    />
                    <div>
                      <h3 className="font-bold text-gray-900 text-base">
                        {ord.product}
                      </h3>
                      <p className="text-xs text-gray-500">
                        {isBuyer ? `Farmer: ${ord.farmerName || 'Assigned Farmer'}` : `Buyer: ${ord.buyerName || 'Contract Buyer'}`}
                      </p>
                      <p className="text-xs font-semibold text-emerald-700 mt-0.5">
                        Farming Domain: <span className="capitalize font-bold text-emerald-900">{ord.category || farmerCategory}</span>
                      </p>
                    </div>
                  </div>

                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                    Accepted Contract
                  </span>
                </div>

                <div className="flex justify-between items-center pt-2 border-t border-gray-100">
                  <span className="text-xs font-bold text-gray-700">
                    Value: {ord.totalPrice || ord.price}
                  </span>

                  {alreadyReviewed ? (
                    <span className="px-3 py-1.5 bg-gray-100 text-gray-600 rounded-xl font-bold text-xs flex items-center gap-1">
                      <CheckCircle2 size={14} className="text-emerald-600" /> Feedback Submitted
                    </span>
                  ) : (
                    <button
                      onClick={() => handleOpenOrderFeedback(ord)}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      Give Order Feedback <ArrowRight size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {acceptedOrders.length === 0 && (
            <div className="col-span-full p-8 bg-white rounded-3xl border border-dashed border-gray-200 text-center">
              <p className="text-gray-700 font-semibold text-base">
                No accepted {categoryLabel.toLowerCase()} contracts found.
              </p>
              <p className="text-gray-400 text-xs mt-1">
                Farmers can only leave feedback for buyers whose {categoryLabel.toLowerCase()} contracts they have accepted. Browse the Marketplace to accept a contract first.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Section 2: Filter Tabs & Verified Feedback Reviews */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <h2 className="text-xl font-bold text-gray-900">
            Verified {categoryLabel} Partner Reviews
          </h2>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-2xl text-xs font-semibold">
            <button
              onClick={() => setSentimentFilter('all')}
              className={`px-3 py-1.5 rounded-xl transition-all ${
                sentimentFilter === 'all'
                  ? 'bg-white text-gray-900 shadow-xs font-bold'
                  : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              All ({categoryFeedbacks.length})
            </button>
            <button
              onClick={() => setSentimentFilter('positive')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1 ${
                sentimentFilter === 'positive'
                  ? 'bg-emerald-600 text-white shadow-xs font-bold'
                  : 'text-gray-500 hover:text-emerald-700'
              }`}
            >
              😊 Positive ({positiveCount})
            </button>
            <button
              onClick={() => setSentimentFilter('neutral')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1 ${
                sentimentFilter === 'neutral'
                  ? 'bg-amber-500 text-white shadow-xs font-bold'
                  : 'text-gray-500 hover:text-amber-700'
              }`}
            >
              😐 Neutral ({neutralCount})
            </button>
            <button
              onClick={() => setSentimentFilter('negative')}
              className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1 ${
                sentimentFilter === 'negative'
                  ? 'bg-rose-600 text-white shadow-xs font-bold'
                  : 'text-gray-500 hover:text-rose-700'
              }`}
            >
              😟 Negative ({negativeCount})
            </button>
          </div>
        </div>

        {/* Review Cards List */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {displayFeedbacks.map((fb) => (
            <div
              key={fb.id}
              className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 space-y-4 hover:border-emerald-300 transition-all group"
            >
              <div className="flex justify-between items-start">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-bold text-gray-900 text-base">
                      {fb.fromName}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-md bg-gray-100 text-gray-600 capitalize font-medium">
                      {fb.fromRole}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400">
                    Product: <span className="font-semibold text-gray-700">{fb.productName} ({fb.category || farmerCategory})</span> • {new Date(fb.createdAt).toLocaleDateString()}
                  </p>
                </div>

                {/* Sentiment Badge */}
                <div
                  className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1 shadow-xs border ${
                    fb.sentiment === 'positive'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : fb.sentiment === 'negative'
                      ? 'bg-rose-50 text-rose-800 border-rose-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {fb.sentiment === 'positive' && '😊 Positive'}
                  {fb.sentiment === 'neutral' && '😐 Neutral'}
                  {fb.sentiment === 'negative' && '😟 Negative'}
                  <span className="opacity-75">({fb.sentimentScore}%)</span>
                </div>
              </div>

              {/* Rating Stars */}
              <div className="flex items-center gap-1 text-amber-400">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    size={16}
                    className={s <= fb.rating ? 'fill-current' : 'text-gray-200'}
                  />
                ))}
                <span className="text-xs font-bold text-gray-700 ml-1">
                  {fb.rating}.0
                </span>
              </div>

              {/* Review Comment */}
              <p className="text-sm text-gray-700 leading-relaxed italic bg-gray-50/70 p-3.5 rounded-2xl border border-gray-100">
                "{fb.comment}"
              </p>

              <div className="flex justify-between items-center text-xs text-gray-400 pt-1 border-t border-gray-100">
                <span className="flex items-center gap-1 text-emerald-700 font-semibold">
                  <CheckCircle2 size={13} /> Verified Accepted {categoryLabel} Contract
                </span>
                <span className="capitalize">To: {fb.toName} ({fb.toRole})</span>
              </div>
            </div>
          ))}

          {displayFeedbacks.length === 0 && (
            <div className="col-span-full text-center py-12 bg-white rounded-3xl border border-dashed border-gray-200">
              <MessageSquare className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-700 font-semibold text-base">
                No {categoryLabel.toLowerCase()} feedback reviews submitted yet.
              </p>
              <p className="text-gray-400 text-xs mt-1">
                Accept {categoryLabel.toLowerCase()} contracts and submit feedback to build your verified reputation score!
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Give Order Feedback Modal */}
      {showModal && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full p-6 md:p-8 shadow-2xl border border-gray-100 relative space-y-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <div>
                <h3 className="font-bold text-gray-900 text-lg">
                  Submit {categoryLabel} Order Feedback
                </h3>
                <p className="text-xs text-gray-500">
                  Feedback is strictly tied to accepted {categoryLabel.toLowerCase()} contracts between Farmer & Buyer.
                </p>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmitFeedback} className="space-y-5">
              {/* Selected Order Card */}
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">
                  Target Accepted {categoryLabel} Contract
                </label>
                {selectedOrder ? (
                  <div className="p-4 bg-emerald-50/70 rounded-2xl border border-emerald-200 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <img
                        src={selectedOrder.productImage}
                        alt={selectedOrder.product}
                        className="w-12 h-12 rounded-xl object-cover"
                      />
                      <div>
                        <p className="font-bold text-emerald-950 text-sm">
                          {selectedOrder.product}
                        </p>
                        <p className="text-xs text-emerald-700">
                          {isBuyer ? `Farmer: ${selectedOrder.farmerName || 'Farmer Partner'}` : `Buyer: ${selectedOrder.buyerName || 'Contract Buyer'}`}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold px-2 py-1 bg-emerald-200 text-emerald-900 rounded-lg capitalize">
                      {selectedOrder.category || farmerCategory}
                    </span>
                  </div>
                ) : (
                  <select
                    required
                    value={selectedOrder?.id || ''}
                    onChange={(e) => {
                      const match = acceptedOrders.find((o) => o.id === e.target.value);
                      setSelectedOrder(match || null);
                    }}
                    className="w-full p-3.5 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-semibold text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">-- Choose Accepted {categoryLabel} Contract --</option>
                    {acceptedOrders.map((ord) => (
                      <option key={ord.id} value={ord.id}>
                        {ord.product} (Order #{ord.id.slice(0, 6)})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Star Rating Picker */}
              <div>
                <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">
                  Rating (1 to 5 Stars)
                </label>
                <div className="flex items-center gap-2 p-3 bg-amber-50/50 rounded-2xl border border-amber-200 justify-center">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      onClick={() => setRating(star)}
                      className="p-1 text-amber-400 hover:scale-115 transition-transform cursor-pointer"
                    >
                      <Star
                        size={32}
                        className={(hoverRating || rating) >= star ? 'fill-current' : 'text-gray-300'}
                      />
                    </button>
                  ))}
                  <span className="text-sm font-black text-amber-700 ml-2">
                    {rating}.0 / 5
                  </span>
                </div>
              </div>

              {/* Comment & AI Live Sentiment Detector */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider">
                    Detailed Review & Feedback
                  </label>

                  {/* AI Live Sentiment Badge */}
                  {comment.trim().length > 3 && (
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1 border ${
                        liveSentiment.sentiment === 'positive'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : liveSentiment.sentiment === 'negative'
                          ? 'bg-rose-100 text-rose-800 border-rose-300'
                          : 'bg-amber-100 text-amber-800 border-amber-300'
                      }`}
                    >
                      {liveSentiment.sentiment === 'positive' && '😊 Positive'}
                      {liveSentiment.sentiment === 'neutral' && '😐 Neutral'}
                      {liveSentiment.sentiment === 'negative' && '😟 Negative'}
                      ({liveSentiment.score}%)
                    </span>
                  )}
                </div>

                <textarea
                  required
                  rows={4}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={`Describe your trade experience regarding ${categoryLabel.toLowerCase()} crop quality, delivery punctuality, or payment...`}
                  className="w-full p-3.5 bg-gray-50 border border-gray-200 rounded-2xl text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 py-3 border border-gray-200 text-gray-700 font-semibold rounded-2xl text-sm hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-2xl text-sm transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" /> Submitting...
                    </>
                  ) : (
                    <>
                      <Send size={16} /> Submit {categoryLabel} Feedback
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
