package home.gnome.chef;
public class ChefDifficultyTest {
    public static void main(String[] args){
        String[] cases={"Легко"," ЛЁГКИЙ ","Средне","Средняя","Сложно","Сложный","—",null};
        int[] levels={1,1,2,2,3,3,0,0};
        for(int i=0;i<cases.length;i++)if(ChefDifficulty.level(cases[i])!=levels[i])throw new AssertionError(cases[i]);
        System.out.println("PASS difficulty levels");
    }
}
