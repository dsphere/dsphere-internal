import { Candidate } from '../../types';

export const updateArrayItem = (
    formData: Partial<Candidate>,
    setFormData: (data: Partial<Candidate>) => void,
    arrayName: keyof Candidate,
    index: number,
    field: string,
    value: any
) => {
    setFormData({
        ...formData,
        [arrayName]: (formData[arrayName] as any[])?.map((item, i) =>
            i === index ? { ...item, [field]: value } : item
        ),
    });
};

export const addArrayItem = (
    formData: Partial<Candidate>,
    setFormData: (data: Partial<Candidate>) => void,
    arrayName: keyof Candidate,
    initialItem: any
) => {
    setFormData({
        ...formData,
        [arrayName]: [...((formData[arrayName] as any[]) || []), initialItem],
    });
};

export const removeArrayItem = (
    formData: Partial<Candidate>,
    setFormData: (data: Partial<Candidate>) => void,
    arrayName: keyof Candidate,
    index: number
) => {
    setFormData({
        ...formData,
        [arrayName]: (formData[arrayName] as any[])?.filter((_, i) => i !== index),
    });
};
