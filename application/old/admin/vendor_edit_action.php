<?php
include('../connection.php');
if(isset($_POST['updateag']))
{


$addRows=isset($_POST['addrow'])?$_POST['addrow']:'';	

	for($i=1;$i<=$addRows;$i++)

	{

	  $upsql="UPDATE t_country SET f_country='".$_POST['weit_'.$i]."' WHERE f_counid='".$_POST['wid_'.$i]."'";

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