<?php

include("../connection.php");

	if(isset($_POST['modiconprice']))
	{
	$addrow=isset($_POST['addrow'])?$_POST['addrow']:'';	

	for($i=1;$i<=$addrow;$i++)

	{

	  $upsql="UPDATE t_agree_conprice SET f_packtyp='".$_POST['stuff_'.$i]."',f_weight='".$_POST['weit_'.$i]."',f_rate='".$_POST['rate_'.$i]."' WHERE f_acid='".$_POST['wid_'.$i]."'";

	 $upitem=mysql_query($upsql) or die(mysql_error());

	 }
	
	if($upitem)
	{
	 $res="Record Updated Successfully...";
	}
	 else
	 {
	 $res="Record Updated Failed...";
	 }
}
 ?>