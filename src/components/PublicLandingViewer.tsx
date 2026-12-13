import React, { useEffect, useState } from 'react';
import { addDoc, collection, doc, getDoc, increment, serverTimestamp, updateDoc } from 'firebase/firestore';
import { CheckCircle2, ArrowRight } from 'lucide-react';
import { db } from '../firebase';
import type { FavoriteDoc, LandingPageDoc } from '../types';

interface PublicLandingViewerProps {
  lpId?: string | null;
  favId?: string | null;
  onExit: () => void;
}

export const PublicLandingViewer: React.FC<PublicLandingViewerProps> = ({ lpId, favId, onExit }) => {
  const [page, setPage] = useState<LandingPageDoc | null>(null);
  const [fav, setFav] = useState<FavoriteDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [orderDone, setOrderDone] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        if (lpId) {
          const snap = await getDoc(doc(db, 'landing_pages', lpId));
          if (active) {
            if (snap.exists()) {
              setPage({ id: snap.id, ...(snap.data() as Omit<LandingPageDoc, 'id'>) });
            } else {
              setError('صفحة الهبوط غير موجودة');
            }
          }
        } else if (favId) {
          const snap = await getDoc(doc(db, 'favorites', favId));
          if (active) {
            if (snap.exists()) {
              setFav({ id: snap.id, ...(snap.data() as Omit<FavoriteDoc, 'id'>) });
            } else {
              setError('الإعلان المشارك غير متاح');
            }
          }
        }
      } catch (err) {
        if (active) {
          const msg = err instanceof Error ? err.message : '';
          setError(/[\u0600-\u06FF]/.test(msg) ? msg : 'في مشكلة في تحميل النتائج، جرب تاني');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [lpId, favId]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC]" dir="rtl">
        <p className="text-sm text-slate-600">جاري التحميل...</p>
      </div>
    );
  }

  if (error || (!page && !fav)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6" dir="rtl">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-4">
          <p className="text-sm text-red-600 font-semibold">{error || 'غير متوفر'}</p>
          <button type="button" onClick={onExit} className="px-4 py-2 bg-slate-900 text-white text-sm font-semibold rounded-lg">
            العودة إلى SouqSpy
          </button>
        </div>
      </div>
    );
  }

  if (fav) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] p-6" dir="rtl">
        <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-700">{fav.collection_name}</span>
            <button type="button" onClick={onExit} className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1">
              <ArrowRight className="w-3.5 h-3.5" /> SouqSpy
            </button>
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">{fav.advertiser_name}</h1>
          {fav.media_url && <img src={fav.media_url} alt={fav.advertiser_name} referrerPolicy="no-referrer" className="w-full rounded-lg border border-slate-200" />}
          <p className="text-sm text-slate-700 whitespace-pre-wrap">{fav.ad_text}</p>
          {fav.ad_library_url && (
            <a href={fav.ad_library_url} target="_blank" rel="noreferrer" className="inline-block px-4 py-2 bg-slate-900 text-white text-sm font-bold rounded-lg">
              عرض الإعلان الأصلي
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] py-10 px-4" dir="rtl">
      <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>الدفع عند الاستلام</span>
          <button type="button" onClick={onExit} className="hover:text-slate-900">
            SouqSpy
          </button>
        </div>

        <div className="space-y-3 border-b border-slate-200 pb-6">
          {page!.image_url && (
            <img
              src={page!.image_url}
              alt={page!.product_name}
              className="w-full max-h-96 object-contain rounded-lg border border-slate-200"
            />
          )}
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">{page!.headline}</h1>
          <p className="text-slate-600 text-sm leading-relaxed">{page!.subheadline}</p>
          <div className="text-2xl font-extrabold font-mono text-emerald-700">
            {page!.price} {page!.currency}
          </div>
          <ul className="space-y-1.5 pt-2 text-sm text-slate-700">
            {(page!.benefits || []).map((b, i) => (
              <li key={i} className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>

        {orderDone ? (
          <div className="p-6 bg-emerald-50 border border-emerald-200 rounded-xl text-center space-y-2">
            <h2 className="text-lg font-bold text-emerald-800">تم استلام طلبك بنجاح!</h2>
            <p className="text-sm text-emerald-700">سيتواصل معك فريق التأكيد قريباً لتوصيل الطلب والدفع عند الاستلام.</p>
          </div>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await addDoc(collection(db, 'landing_pages', page!.id, 'orders'), {
                customer_name: customerName.trim(),
                phone: phone.trim(),
                city: city.trim(),
                address: address.trim(),
                quantity,
                created_at: serverTimestamp(),
              });
              try {
                await updateDoc(doc(db, 'landing_pages', page!.id), {
                  orders_count: increment(1),
                });
              } catch {
                // public visitor cannot update parent page doc; owner sees orders subcollection
              }
              setOrderDone(true);
            }}
            className="space-y-4"
          >
            <h2 className="text-lg font-bold text-slate-900">أدخل بياناتك للطلب الآن</h2>
            <input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="الاسم بالكامل" className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg" />
            <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="رقم الهاتف / واتساب" className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg" />
            <div className="grid grid-cols-2 gap-3">
              <input required value={city} onChange={(e) => setCity(e.target.value)} placeholder="المدينة / المحافظة" className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg" />
              <input type="number" min={1} max={20} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="العنوان التفصيلي" className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg" />
            <button type="submit" className="w-full py-3 bg-emerald-600 text-white text-sm font-bold rounded-lg hover:bg-emerald-700">
              {page!.cta_text || 'اطلب الآن — الدفع عند الاستلام'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
