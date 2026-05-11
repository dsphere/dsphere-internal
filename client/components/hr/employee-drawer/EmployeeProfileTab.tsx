import React from 'react';
import { User, Briefcase, IdCard, MapPin, CalendarDays } from 'lucide-react';
import DatePicker from '../../uicontrols/DatePicker';
import { formatDateForDisplay } from '../../../utils/dateDisplay';
import { EmployeeFormState } from './types';

interface EmployeeProfileTabProps {
  tt: (key: string, fallback: string) => string;
  employeeForm: EmployeeFormState;
  setEmployeeForm: React.Dispatch<React.SetStateAction<EmployeeFormState>>;
  readOnly?: boolean;
}

const employmentTypeOptions = ['Full Time', 'Outsource', 'Trainee', 'Contract Worker'];
const politicsStatusOptions = ['群众', '共青团员', '中共党员', '中共预备党员', '民主党派', '无党派人士', 'Others'];
const chineseNationalityOptions = [
  '汉族', '蒙古族', '回族', '藏族', '维吾尔族', '苗族', '彝族', '壮族', '布依族', '朝鲜族',
  '满族', '侗族', '瑶族', '白族', '土家族', '哈尼族', '哈萨克族', '傣族', '黎族', '傈僳族',
  '佤族', '畲族', '高山族', '拉祜族', '水族', '东乡族', '纳西族', '景颇族', '柯尔克孜族', '土族',
  '达斡尔族', '仫佬族', '羌族', '布朗族', '撒拉族', '毛难族', '仡佬族', '锡伯族', '阿昌族', '普米族',
  '塔吉克族', '怒族', '乌孜别克族', '俄罗斯族', '鄂温克族', '德昂族', '保安族', '裕固族', '京族', '塔塔尔族',
  '独龙族', '鄂伦春族', '赫哲族', '门巴族', '珞巴族', '基诺族'
];
const chinaProvinceCities: Record<string, string[]> = {
  Beijing: ['Beijing'],
  Tianjin: ['Tianjin'],
  Shanghai: ['Shanghai'],
  Chongqing: ['Chongqing'],
  Guangdong: ['Guangzhou', 'Shenzhen', 'Dongguan', 'Foshan', 'Zhuhai'],
  Zhejiang: ['Hangzhou', 'Ningbo', 'Wenzhou', 'Jiaxing'],
  Jiangsu: ['Nanjing', 'Suzhou', 'Wuxi', 'Nantong'],
  Fujian: ['Fuzhou', 'Xiamen', 'Quanzhou'],
  Shandong: ['Jinan', 'Qingdao', 'Yantai'],
  Sichuan: ['Chengdu', 'Mianyang', 'Deyang'],
  Hubei: ['Wuhan', 'Yichang', 'Xiangyang'],
  Hunan: ['Changsha', 'Zhuzhou', 'Xiangtan'],
  Henan: ['Zhengzhou', 'Luoyang', 'Nanyang'],
  Hebei: ['Shijiazhuang', 'Tangshan', 'Baoding'],
  Anhui: ['Hefei', 'Wuhu', 'Bengbu'],
  Jiangxi: ['Nanchang', 'Ganzhou', 'Jiujiang'],
  Shaanxi: ['Xi’an', 'Xianyang', 'Baoji'],
  Shanxi: ['Taiyuan', 'Datong', 'Changzhi'],
  Liaoning: ['Shenyang', 'Dalian', 'Anshan'],
  Jilin: ['Changchun', 'Jilin City'],
  Heilongjiang: ['Harbin', 'Qiqihar'],
  Yunnan: ['Kunming', 'Dali', 'Lijiang'],
  Guizhou: ['Guiyang', 'Zunyi'],
  Guangxi: ['Nanning', 'Liuzhou', 'Guilin'],
  Hainan: ['Haikou', 'Sanya'],
  Gansu: ['Lanzhou', 'Tianshui'],
  Qinghai: ['Xining'],
  Ningxia: ['Yinchuan'],
  Xinjiang: ['Urumqi', 'Karamay'],
  Tibet: ['Lhasa'],
  InnerMongolia: ['Hohhot', 'Baotou'],
  HongKong: ['Hong Kong'],
  Macau: ['Macau'],
  Taiwan: ['Taipei', 'Kaohsiung', 'Taichung']
};

const EmployeeProfileTab: React.FC<EmployeeProfileTabProps> = ({
  tt,
  employeeForm,
  setEmployeeForm,
  readOnly = false
}) => {
  const [selectedResidenceProvince, selectedResidenceCity] = String(employeeForm.registeredResidenceCity || '')
    .split('/')
    .map((item) => item.trim());
  const cityOptions = selectedResidenceProvince ? (chinaProvinceCities[selectedResidenceProvince] || []) : [];
  const setRegisteredResidence = (province: string, city: string) => {
    const text = [province, city].filter(Boolean).join(' / ');
    setEmployeeForm((prev) => ({ ...prev, registeredResidenceCity: text }));
  };
  const displayValue = (value: any) => {
    const text = String(value ?? '').trim();
    return text || '-';
  };

  const ReadOnlyField: React.FC<{ label: string; value: any; isDate?: boolean }> = ({ label, value, isDate = false }) => (
    <div className="space-y-1.5">
      <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</div>
      <div className="text-sm text-gray-900 leading-6">{isDate ? formatDateForDisplay(value) : displayValue(value)}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Personal Information Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <User size={16} /> Personal Information
        </h3>
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              {readOnly ? (
                <ReadOnlyField label={tt('hr.field.fullName', 'Full Name')} value={employeeForm.fullName} />
              ) : (
                <>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.fullName', 'Full Name')}</label>
                  <input
                    className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                    value={employeeForm.fullName}
                    onChange={(e) => setEmployeeForm((prev) => ({ ...prev, fullName: e.target.value }))}
                  />
                </>
              )}
            </div>
            <div>
              {readOnly ? (
                <ReadOnlyField label={tt('hr.field.email', 'Email')} value={employeeForm.email} />
              ) : (
                <>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.email', 'Email')}</label>
                  <input
                    type="email"
                    className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                    value={employeeForm.email}
                    onChange={(e) => setEmployeeForm((prev) => ({ ...prev, email: e.target.value }))}
                  />
                </>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              {readOnly ? (
                <ReadOnlyField label={tt('hr.field.personalEmail', 'Personal Email')} value={employeeForm.personalEmail} />
              ) : (
                <>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.personalEmail', 'Personal Email')}</label>
                  <input
                    type="email"
                    className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                    value={employeeForm.personalEmail}
                    onChange={(e) => setEmployeeForm((prev) => ({ ...prev, personalEmail: e.target.value }))}
                  />
                </>
              )}
            </div>
            <div>
              {readOnly ? (
                <ReadOnlyField label={tt('hr.field.phone', 'Phone')} value={employeeForm.phone} />
              ) : (
                <>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.phone', 'Phone')}</label>
                  <input
                    className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                    value={employeeForm.phone}
                    onChange={(e) => setEmployeeForm((prev) => ({ ...prev, phone: e.target.value }))}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Employment Details Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <Briefcase size={16} /> Employment Details
        </h3>
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              {readOnly ? (
                <ReadOnlyField label={tt('hr.field.type', 'Type')} value={employeeForm.employmentType} />
              ) : (
                <>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.type', 'Type')}</label>
                  <select
                    className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    value={employeeForm.employmentType}
                    onChange={(e) => setEmployeeForm((prev) => ({ ...prev, employmentType: e.target.value }))}
                  >
                    {employmentTypeOptions.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </>
              )}
            </div>
            <div>
              {readOnly ? (
                <ReadOnlyField label={tt('hr.field.politicsStatus', 'Politics Status')} value={employeeForm.politicsStatus} />
              ) : (
                <>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.politicsStatus', 'Politics Status')}</label>
                  <select
                    className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    value={employeeForm.politicsStatus}
                    onChange={(e) => setEmployeeForm((prev) => ({ ...prev, politicsStatus: e.target.value }))}
                  >
                    <option value="">{tt('common.select', 'Select')}</option>
                    {politicsStatusOptions.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Identity & Nationality Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <IdCard size={16} /> Identity & Nationality
        </h3>
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              {readOnly ? (
                <ReadOnlyField label={tt('hr.field.chineseIdNumber', 'Chinese ID Number')} value={employeeForm.chineseIdNumber} />
              ) : (
                <>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.chineseIdNumber', 'Chinese ID Number')}</label>
                  <input
                    className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                    value={employeeForm.chineseIdNumber}
                    onChange={(e) => setEmployeeForm((prev) => ({ ...prev, chineseIdNumber: e.target.value }))}
                  />
                </>
              )}
            </div>
            <div>
              {readOnly ? (
                <ReadOnlyField label={tt('hr.field.nation', 'Nation')} value={employeeForm.nation} />
              ) : (
                <>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.nation', 'Nation')}</label>
                  <input
                    className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                    value={employeeForm.nation}
                    onChange={(e) => setEmployeeForm((prev) => ({ ...prev, nation: e.target.value }))}
                  />
                </>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              {readOnly ? (
                <ReadOnlyField label={tt('hr.field.chineseNationality', 'Chinese Nationality')} value={employeeForm.chineseNationality} />
              ) : (
                <>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.chineseNationality', 'Chinese Nationality')}</label>
                  <select
                    className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    value={employeeForm.chineseNationality}
                    onChange={(e) => setEmployeeForm((prev) => ({ ...prev, chineseNationality: e.target.value }))}
                  >
                    <option value="">{tt('common.select', 'Select')}</option>
                    {chineseNationalityOptions.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </>
              )}
            </div>
            <div>
              {readOnly ? (
                <ReadOnlyField label={tt('hr.field.birthDate', 'Birth Date')} value={employeeForm.birthDate} isDate />
              ) : (
                <>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.birthDate', 'Birth Date')}</label>
                  <div className="mt-1">
                    <DatePicker
                      value={employeeForm.birthDate}
                      onChange={(value) => setEmployeeForm((prev) => ({ ...prev, birthDate: value }))}
                      placeholder={tt('hr.field.birthDate', 'Birth Date')}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Address Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <MapPin size={16} /> Address
        </h3>
        <div className="space-y-4">
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.homeAddress', 'Home Address')} value={employeeForm.homeAddress} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.homeAddress', 'Home Address')}</label>
                <input
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                  value={employeeForm.homeAddress}
                  onChange={(e) => setEmployeeForm((prev) => ({ ...prev, homeAddress: e.target.value }))}
                />
              </>
            )}
          </div>
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.registeredResidenceCity', 'Registered Residence City')} value={employeeForm.registeredResidenceCity} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.registeredResidenceCity', 'Registered Residence City')}</label>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <select
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    value={selectedResidenceProvince || ''}
                    onChange={(e) => setRegisteredResidence(e.target.value, '')}
                  >
                    <option value="">{tt('hr.field.province', 'Province')}</option>
                    {Object.keys(chinaProvinceCities).map((province) => (
                      <option key={province} value={province}>{province}</option>
                    ))}
                  </select>
                  <select
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    value={selectedResidenceCity || ''}
                    onChange={(e) => setRegisteredResidence(selectedResidenceProvince || '', e.target.value)}
                    disabled={!selectedResidenceProvince}
                  >
                    <option value="">{tt('hr.field.city', 'City')}</option>
                    {cityOptions.map((city) => (
                      <option key={city} value={city}>{city}</option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.registeredResidenceFullAddress', 'Registered Residence Full Address')} value={employeeForm.registeredResidenceFullAddress} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.registeredResidenceFullAddress', 'Registered Residence Full Address')}</label>
                <input
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                  value={employeeForm.registeredResidenceFullAddress}
                  onChange={(e) => setEmployeeForm((prev) => ({ ...prev, registeredResidenceFullAddress: e.target.value }))}
                />
              </>
            )}
          </div>
        </div>
      </div>

      {/* Work Dates Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <CalendarDays size={16} /> Work Dates
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.firstWorkingDate', 'First Working Date')} value={employeeForm.firstWorkingDate} isDate />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.firstWorkingDate', 'First Working Date')}</label>
                <div className="mt-1">
                  <DatePicker
                    value={employeeForm.firstWorkingDate}
                    onChange={(value) => setEmployeeForm((prev) => ({ ...prev, firstWorkingDate: value }))}
                    placeholder={tt('hr.field.firstWorkingDate', 'First Working Date')}
                  />
                </div>
              </>
            )}
          </div>
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.lastWorkingDay', 'Last Working Day')} value={employeeForm.lastWorkingDay} isDate />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.lastWorkingDay', 'Last Working Day')}</label>
                <div className="mt-1">
                  <DatePicker
                    value={employeeForm.lastWorkingDay}
                    onChange={(value) => setEmployeeForm((prev) => ({ ...prev, lastWorkingDay: value }))}
                    placeholder={tt('hr.field.lastWorkingDay', 'Last Working Day')}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default EmployeeProfileTab;
