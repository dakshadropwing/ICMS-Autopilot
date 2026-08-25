<?php 
header ("Content-type:text/xml");
include("../connection.php");
        $id=$_GET['id'];
		

        
		 $qry1="Select * from t_booklet where f_comname='$id'" ;
		 $sql=mysql_query($qry1);
		 $rws=mysql_fetch_array($sql);
	     $agid=$rws['f_bkid'];
		if(qry1)
		{
		   $re="select * from t_booknumber where f_bkid='$agid' and f_status='Active'";
		      $s=mysql_query($re);
		 
	     echo "<fields>";
				while($r=mysql_fetch_array($s))
				{
					echo "<entry>";
					echo "<id>". $r['f_bookid']. "</id>";
					echo "<name>".$r['f_awbno']."</name>";
					echo "</entry>";	  
				}
		echo "</fields>";
		  }
					 
				
?>